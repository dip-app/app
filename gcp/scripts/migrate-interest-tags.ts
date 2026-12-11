// One-off migration of the global interest catalog (`tags/{id}`) to the ten broad interests: Fitness, Outdoors, Exploring,
// Food & Drink, Crafting, Games, Music, Learning, Volunteering, Wellness. Narrow tags fold into a broad one (Cooking into
// Food & Drink, Carpentry into Crafting, Energetic into Fitness), vibes are dropped (Hype, Bonding, Social), and every
// stored tag id list is remapped. Tags with a name it does not know are left alone and reported. Planning is pure and
// unit-tested: gcp/scripts/migrate-interest-tags-plan.ts. Conventions: docs/ops/seed-data.md. DRY RUN by default.
//
//   Emulator:   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node --import tsx gcp/scripts/migrate-interest-tags.ts [--apply]
//   Production: node --import tsx gcp/scripts/migrate-interest-tags.ts --project <ID>                                   (dry run)
//               node --import tsx gcp/scripts/migrate-interest-tags.ts --project <ID> --apply --yes-owner-approved [--manifest <file.json>]
//   Undo:       node --import tsx gcp/scripts/migrate-interest-tags.ts --project <ID> --undo <manifest.json> [--apply --yes-owner-approved]
//
// Apply order: write the manifest (every before-value), create or rename the ten interest documents, remap
// users/{uid}.interestTagIds (cap 10), companies/*/events/*.tagIds (with `tagRemapId` set to the run id, so the
// event-change triggers treat it as a catalog remap and send no "event changed" push or calendar update),
// companies/*/challenges/*.tagIds and the tag lists inside companies/*/aiCache/* (saved Dipbot ideas and suggestions),
// then delete the dropped and merged tag documents, then reconcile companies/*/tagStats with the same code as
// backfill-tag-stats.ts. An event or weekly theme whose tags were all dropped gets the interest of its cover's theme.
// Every write carries a last-update-time precondition: a document changed in between is reported and skipped (rerun).
// Triggers fired: onUserInterestsWritten (tag counts), onUserProfileUpdated and the email user trigger on users;
// assignEventPointsOnWrite, onEventChanged and calendarInviteOnEventUpdated on events (no points, push or email change).
// Undo restores the recorded values on documents still exactly as this run left them, recreates deleted tag documents
// under their ids, deletes created ones, and reconciles tag stats again. Export Firestore before a production apply.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { reconcileAllCompanies, type ReconcileReport } from "../functions/src/modules/tags/application/reconcileTagStats";
import { FirestoreTagReconcileStore } from "../functions/src/modules/tags/infrastructure/firestoreTagReconcile";
import { FirestoreTagCatalog } from "../functions/src/modules/tags/infrastructure/firestoreTagStats";
import { coverByKey } from "../functions/src/modules/covers/domain/coverCatalog";
import {
  changedFields, decodeValue, encodeValue, fallbackForTheme, planTags, remapDeep, remapIds, themeFromCoverURL,
  type TagDoc, type TagPlan, type TagUpsert,
} from "./migrate-interest-tags-plan";

// firebase-admin lives in the Functions workspace; load it from there (docs/ops/seed-data.md).
const req = createRequire(require.resolve("../functions/package.json"));
const { getApps, initializeApp } = req("firebase-admin/app") as typeof import("firebase-admin/app");
const { FieldValue, getFirestore, Timestamp } = req("firebase-admin/firestore") as typeof import("firebase-admin/firestore");
type Firestore = import("firebase-admin/firestore").Firestore;
type DocSnap = import("firebase-admin/firestore").DocumentSnapshot;

const SCRIPT = "gcp/scripts/migrate-interest-tags.ts";
const INTEREST_CAP = 10;

const args = process.argv.slice(2);
const KNOWN = new Set(["--project", "--apply", "--yes-owner-approved", "--manifest", "--undo", "--allow-mass-delete"]);
const valueOf = (flag: string) => {
  const i = args.indexOf(flag);
  const v = i >= 0 ? args[i + 1] : undefined;
  if (i >= 0 && (!v || v.startsWith("--"))) { console.error(`${flag} needs a value`); process.exit(2); }
  return v;
};
for (const [i, a] of args.entries()) {
  if (a.startsWith("--") && !KNOWN.has(a)) { console.error(`unknown argument ${a}`); process.exit(2); }
  if (!a.startsWith("--") && !["--project", "--manifest", "--undo"].includes(args[i - 1] ?? "")) { console.error(`unexpected argument ${a}`); process.exit(2); }
}
const project = valueOf("--project");
const manifestArg = valueOf("--manifest");
const undoPath = valueOf("--undo");
const apply = args.includes("--apply");
const ownerApproved = args.includes("--yes-owner-approved");
// Passed through to the tag stats reconcile (more than half of a company's stat docs deleted).
const allowMassDelete = args.includes("--allow-mass-delete");

const host = process.env.FIRESTORE_EMULATOR_HOST ?? "";
const localEmulator = /^(127\.0\.0\.1|localhost):[0-9]+$/.test(host);
if (host && !localEmulator) {
  console.error("Refusing to run: FIRESTORE_EMULATOR_HOST must point at 127.0.0.1 or localhost.");
  process.exit(2);
}
if (!localEmulator && !project) {
  console.error("Refusing to run: set FIRESTORE_EMULATOR_HOST to a local emulator, or pass --project <id> explicitly (production needs owner approval).");
  process.exit(2);
}
const target = localEmulator ? `emulator ${host}` : `LIVE project ${project}`;
console.log(`${apply ? "APPLY" : "DRY-RUN"} ${target}${undoPath ? ` undo ${undoPath}` : ""}`);
if (!localEmulator) {
  console.log(`*** LIVE PROJECT ${project}: production use needs owner approval (docs/ops/seed-data.md). ***`);
  if (apply && !ownerApproved) {
    console.error("Refusing to apply to a live project without --yes-owner-approved.");
    process.exit(2);
  }
}

const projectId = project ?? process.env.GCLOUD_PROJECT ?? "demo-dip";
const app = getApps()[0] ?? initializeApp({ projectId });
const db = getFirestore(app);

interface DocChange {
  path: string;
  kind: "user" | "event" | "challenge" | "aiCache";
  /** Encoded values of the changed top-level fields. */
  before: Record<string, unknown>;
  after: Record<string, unknown>;
  note?: "fallback" | "emptied";
  outcome?: "written" | "skippedConcurrent" | "restored" | "changedSinceRun";
}

interface Manifest {
  project: string; script: string; gitCommit: string; args: string[]; runId: string; startedAt: string;
  tags: { before: { id: string; data: unknown }[]; upserts: TagUpsert[]; deletions: string[]; unknown: string[] };
  docs: DocChange[];
  tagOutcomes: { id: string; action: string; outcome: string }[];
}

const gitCommit = () => {
  try { return execSync("git rev-parse HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { return "unknown"; }
};
const decode = (value: unknown) => decodeValue(value, (s, n) => new Timestamp(s, n));
const same = (a: unknown, b: unknown) => JSON.stringify(encodeValue(a)) === JSON.stringify(b);
const isPrecondition = (error: unknown) => {
  const code = (error as { code?: unknown } | null)?.code;
  return code === 9 || code === 5 || code === 6 || code === "failed-precondition" || code === "not-found" || code === "already-exists";
};

async function forEachLimit<T>(items: readonly T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) await fn(items[next++]!);
  }));
}

async function reconcile(): Promise<number> {
  console.log("\nReconciling companies/*/tagStats (same code as backfill-tag-stats.ts) ...");
  const deps = { catalog: new FirestoreTagCatalog(db, 0), store: new FirestoreTagReconcileStore(db) };
  const { reports, failedCompanies } = await reconcileAllCompanies(deps, {
    force: true, allowMassDelete, dryRun: false, onWarn: (event, fields) => console.warn(event, JSON.stringify(fields)),
    onFailure: (companyId, error) => console.error(`company ${companyId} FAILED: ${error instanceof Error ? error.message : "unknown error"}`),
  });
  const sum = (pick: (r: ReconcileReport) => number) => reports.reduce((total, r) => total + pick(r), 0);
  console.log(`tagStats: companies=${reports.length} failed=${failedCompanies.length} corrected=${sum((r) => r.corrected)} deleted=${sum((r) => r.deleted)} ` +
    `skippedConcurrent=${sum((r) => r.skippedConcurrent)}`);
  if (failedCompanies.length > 0) console.log("Rerun `node --import tsx gcp/scripts/backfill-tag-stats.ts ... --apply` for the failed companies.");
  return failedCompanies.length;
}

/** Collects the documents that hold tag ids and what each would become. */
async function planDocs(plan: TagPlan): Promise<{ changes: DocChange[]; snaps: Map<string, DocSnap>; counts: Record<string, number> }> {
  const changes: DocChange[] = [];
  const snaps = new Map<string, DocSnap>();
  const counts: Record<string, number> = { users: 0, events: 0, challenges: 0, aiCache: 0 };
  const coverThemes = (key: string) => coverByKey(key)?.themes ?? null;

  const users = await db.collection("users").get();
  counts.users = users.size;
  for (const doc of users.docs) {
    const before = doc.get("interestTagIds");
    const r = remapIds(before, plan.idMap, { cap: INTEREST_CAP });
    if (!r.changed) continue;
    snaps.set(doc.ref.path, doc);
    changes.push({ path: doc.ref.path, kind: "user", before: { interestTagIds: encodeValue(before) }, after: { interestTagIds: r.next }, ...(r.emptied ? { note: "emptied" as const } : {}) });
  }

  const companies = await db.collection("companies").listDocuments();
  for (const company of companies) {
    for (const [sub, kind] of [["events", "event"], ["challenges", "challenge"]] as const) {
      const snap = await company.collection(sub).get();
      counts[sub] = (counts[sub] ?? 0) + snap.size;
      for (const doc of snap.docs) {
        const before = doc.get("tagIds");
        const fallback = fallbackForTheme(plan, themeFromCoverURL(doc.get("coverImageURL"), coverThemes));
        const r = remapIds(before, plan.idMap, { fallback });
        if (!r.changed) continue;
        snaps.set(doc.ref.path, doc);
        changes.push({
          path: doc.ref.path, kind, before: { tagIds: encodeValue(before) }, after: { tagIds: r.next },
          ...(r.usedFallback ? { note: "fallback" as const } : r.emptied ? { note: "emptied" as const } : {}),
        });
      }
    }
    const caches = await company.collection("aiCache").get();
    for (const doc of caches.docs) {
      const data = doc.data();
      const r = remapDeep(data, plan.idMap);
      if (!r.changed) continue;
      counts.aiCache = (counts.aiCache ?? 0) + 1;
      const after = r.value as Record<string, unknown>;
      const fields = changedFields(data, after);
      snaps.set(doc.ref.path, doc);
      changes.push({
        path: doc.ref.path, kind: "aiCache",
        before: Object.fromEntries(fields.map((f) => [f, encodeValue(data[f])])),
        after: Object.fromEntries(fields.map((f) => [f, encodeValue(after[f])])),
      });
    }
  }
  return { changes, snaps, counts };
}

function printPlan(plan: TagPlan, changes: DocChange[], counts: Record<string, number>) {
  console.log("\nTag classification:");
  console.table(plan.rows.map((r) => ({ id: r.id, name: r.name, class: r.classification, target: r.target ?? "", outcome: r.outcome, becomes: r.outcome === "merge" ? plan.idMap.get(r.id) : "" })));
  console.log("\nInterest documents after migration:");
  console.table(plan.upserts.map((u) => ({ id: u.id, action: u.action, name: u.set.name, sortOrder: u.set.sortOrder, icon: u.set.icon ?? "(kept)" })));
  console.log(`Deletions (after remapping): ${plan.deletions.length ? plan.deletions.join(", ") : "none"}`);
  if (plan.unknown.length) console.log(`UNKNOWN names, left alone (map them by hand or extend the name map): ${plan.unknown.join(", ")}`);
  for (const kind of ["user", "event", "challenge", "aiCache"] as const) {
    const list = changes.filter((c) => c.kind === kind);
    const scanned = kind === "user" ? counts.users : kind === "event" ? counts.events : kind === "challenge" ? counts.challenges : undefined;
    console.log(`\n${kind}: ${list.length} to change${scanned !== undefined ? ` of ${scanned}` : ""}` +
      `${list.some((c) => c.note === "fallback") ? `, ${list.filter((c) => c.note === "fallback").length} given their cover theme's interest` : ""}` +
      `${list.some((c) => c.note === "emptied") ? `, ${list.filter((c) => c.note === "emptied").length} left with no tags` : ""}`);
    for (const c of list.slice(0, 5)) console.log(`  ${c.path} ${JSON.stringify(c.kind === "aiCache" ? Object.keys(c.after) : c.before)} -> ${JSON.stringify(c.kind === "aiCache" ? "(nested tag lists)" : c.after)}`);
    if (list.length > 5) console.log(`  ... ${list.length - 5} more`);
  }
}

async function migrate() {
  const runId = `migrate-interest-tags-${randomUUID()}`;
  const startedAt = new Date();
  const tagSnap = await db.collection("tags").get();
  const tagDocs: TagDoc[] = tagSnap.docs.map((d) => ({ id: d.id, data: d.data() }));
  const tagSnaps = new Map(tagSnap.docs.map((d) => [d.id, d]));
  const plan = planTags(tagDocs, () => db.collection("tags").doc().id);
  const { changes, snaps, counts } = await planDocs(plan);
  printPlan(plan, changes, counts);

  const tagWrites = plan.upserts.filter((u) => u.action !== "unchanged").length;
  if (tagWrites === 0 && plan.deletions.length === 0 && changes.length === 0) {
    console.log("\nNothing to migrate: the catalog is already the ten broad interests.");
    return;
  }
  if (!apply) {
    console.log("\nDry run: nothing was written. Re-run with --apply (and --yes-owner-approved on a live project) to write.");
    return;
  }

  const manifest: Manifest = {
    project: projectId, script: SCRIPT, gitCommit: gitCommit(), args, runId, startedAt: startedAt.toISOString(),
    tags: { before: tagDocs.map((d) => ({ id: d.id, data: encodeValue(d.data) })), upserts: plan.upserts, deletions: plan.deletions, unknown: plan.unknown },
    docs: changes, tagOutcomes: [],
  };
  const path = manifestArg ?? `seed-manifests/migrate-interest-tags-${startedAt.toISOString().replace(/[:.]/g, "-")}.json`;
  if (!manifestArg) mkdirSync("seed-manifests", { recursive: true });
  if (existsSync(path)) throw new Error(`${path} exists`);
  const save = () => writeFileSync(path, JSON.stringify(manifest, null, 1));
  save();
  console.log(`\nmanifest ${path} (written before any change)`);

  // 1. Interest documents: create missing ones, rename and reorder survivors.
  for (const u of plan.upserts) {
    if (u.action === "unchanged") continue;
    const ref = db.doc(`tags/${u.id}`);
    try {
      if (u.action === "create") await ref.create(u.set);
      else await ref.update(u.set, { lastUpdateTime: tagSnaps.get(u.id)!.updateTime! });
      manifest.tagOutcomes.push({ id: u.id, action: u.action, outcome: "written" });
    } catch (error) {
      if (!isPrecondition(error)) throw error;
      manifest.tagOutcomes.push({ id: u.id, action: u.action, outcome: "skippedConcurrent" });
      console.error(`tags/${u.id} changed during the run; stopping before any remap. Rerun the dry run.`);
      save();
      process.exitCode = 1;
      return;
    }
  }
  save();

  // 2. Remap stored lists.
  await forEachLimit(changes, 10, async (c) => {
    const data = Object.fromEntries(Object.entries(c.after).map(([k, v]) => [k, decode(v)]));
    if (c.kind === "event") data.tagRemapId = runId;
    try {
      await db.doc(c.path).update(data, { lastUpdateTime: snaps.get(c.path)!.updateTime! });
      c.outcome = "written";
    } catch (error) {
      if (!isPrecondition(error)) throw error;
      c.outcome = "skippedConcurrent";
    }
  });
  save();
  const skipped = changes.filter((c) => c.outcome === "skippedConcurrent");
  console.log(`remapped ${changes.length - skipped.length} documents, ${skipped.length} skipped (changed during the run)`);
  for (const c of skipped) console.log(`  skipped ${c.path}`);

  // 3. Delete dropped and merged tag documents (never unknown ones). Kept if anything was skipped, so no list points at a missing tag.
  if (skipped.length > 0) {
    console.log("Tag deletions postponed: rerun the migration (it picks up the skipped documents), which then deletes them.");
  } else {
    for (const id of plan.deletions) {
      try {
        await db.doc(`tags/${id}`).delete({ lastUpdateTime: tagSnaps.get(id)!.updateTime! });
        manifest.tagOutcomes.push({ id, action: "delete", outcome: "written" });
      } catch (error) {
        if (!isPrecondition(error)) throw error;
        manifest.tagOutcomes.push({ id, action: "delete", outcome: "skippedConcurrent" });
        console.log(`  tags/${id} changed during the run; not deleted`);
      }
    }
    save();
  }

  // 4. Tag counts.
  const failed = await reconcile();
  console.log(`\nDone. manifest ${path}`);
  process.exitCode = failed > 0 || skipped.length > 0 ? 1 : 0;
}

async function undo(file: string) {
  const manifest = JSON.parse(readFileSync(file, "utf8")) as Manifest;
  if (manifest.script !== SCRIPT) throw new Error(`manifest is from ${manifest.script}`);
  if (manifest.project !== projectId) throw new Error(`manifest is for project ${manifest.project}`);
  const runId = `undo-${manifest.runId}-${randomUUID().slice(0, 8)}`;
  const written = (id: string, action: string) => manifest.tagOutcomes.some((o) => o.id === id && o.action === action && o.outcome === "written");
  const beforeOf = new Map(manifest.tags.before.map((t) => [t.id, t.data]));
  const report = (verb: string, what: string) => console.log(`${apply ? verb : `would ${verb}`} ${what}`);

  // 1. Tag documents back first, so restored lists never point at a missing tag.
  for (const id of manifest.tags.deletions.filter((d) => written(d, "delete"))) {
    const snap = await db.doc(`tags/${id}`).get();
    if (snap.exists) { console.log(`exists, skip recreate tags/${id}`); continue; }
    report("recreate", `tags/${id}`);
    if (apply) await db.doc(`tags/${id}`).create(decode(beforeOf.get(id)) as Record<string, unknown>);
  }
  for (const u of manifest.tags.upserts.filter((x) => x.action === "update" && written(x.id, "update"))) {
    const snap = await db.doc(`tags/${u.id}`).get();
    if (!snap.exists || snap.get("name") !== u.set.name || snap.get("sortOrder") !== u.set.sortOrder) { console.log(`changed since the run, skip tags/${u.id}`); continue; }
    report("restore", `tags/${u.id} -> ${JSON.stringify((beforeOf.get(u.id) as { name?: unknown } | undefined)?.name)}`);
    if (!apply) continue;
    const data: Record<string, unknown> = { ...(decode(beforeOf.get(u.id)) as Record<string, unknown>) };
    for (const key of Object.keys(snap.data() ?? {})) if (!(key in data)) data[key] = FieldValue.delete();
    await db.doc(`tags/${u.id}`).update(data, { lastUpdateTime: snap.updateTime! });
  }

  // 2. Stored lists still exactly as the run left them.
  let restored = 0;
  let changedSince = 0;
  for (const c of manifest.docs.filter((d) => d.outcome === "written")) {
    const snap = await db.doc(c.path).get();
    const unchanged = snap.exists && Object.entries(c.after).every(([k, v]) => same(snap.get(k), v));
    if (!unchanged) { changedSince += 1; console.log(`changed since the run, skip ${c.path}`); continue; }
    restored += 1;
    if (!apply) continue;
    const data: Record<string, unknown> = Object.fromEntries(Object.entries(c.before).map(([k, v]) => [k, decode(v)]));
    for (const [k, v] of Object.entries(data)) if (v === undefined) data[k] = FieldValue.delete();
    if (c.kind === "event") data.tagRemapId = runId;
    try {
      await db.doc(c.path).update(data, { lastUpdateTime: snap.updateTime! });
    } catch (error) {
      if (!isPrecondition(error)) throw error;
      console.log(`changed during undo, skip ${c.path}`);
    }
  }
  console.log(`${apply ? "restored" : "would restore"} ${restored} documents, ${changedSince} changed since the run (left as they are)`);

  // 3. Interest documents the run created.
  for (const u of manifest.tags.upserts.filter((x) => x.action === "create" && written(x.id, "create"))) {
    const snap = await db.doc(`tags/${u.id}`).get();
    if (!snap.exists || snap.get("name") !== u.set.name) { console.log(`changed since the run, skip delete tags/${u.id}`); continue; }
    report("delete", `tags/${u.id} (${u.set.name})`);
    if (apply) await db.doc(`tags/${u.id}`).delete({ lastUpdateTime: snap.updateTime! });
  }

  if (!apply) {
    console.log("\nDry run: nothing was written. Re-run with --apply (and --yes-owner-approved on a live project) to undo.");
    return;
  }
  process.exitCode = (await reconcile()) > 0 ? 1 : 0;
}

(undoPath ? undo(undoPath) : migrate()).catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "unknown error");
  process.exit(1);
});
