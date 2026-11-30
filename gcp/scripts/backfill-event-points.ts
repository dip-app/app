#!/usr/bin/env -S node --import tsx
/**
 * One-off backfill of Dipbot event points (docs/contracts/callables.md, "Event points") for events created before the
 * feature: upcoming, scheduled events of one company that award 0 points and have no points source. Each event goes
 * through the same service the `assignEventPointsOnWrite` trigger runs (`assignEventPoints`, includeUnassigned): Dipbot
 * (AI_MODEL_EVENT_POINTS, default gpt-6-luna) when AI is on for the deployment and the company and within its budget,
 * else the deterministic rule (source "fallback"). It never touches an organizer's override, a started event or the
 * points ledger. Conventions: docs/ops/seed-data.md. DRY-RUN BY DEFAULT (rule values only, no model call, no spend).
 *
 *   node --import tsx gcp/scripts/backfill-event-points.ts --project <ID> --company <ID> [--apply] [--no-ai] [--manifest <file.json>]
 *   node --import tsx gcp/scripts/backfill-event-points.ts --project <ID> --undo <manifest.json> [--apply]
 *
 * AI: the model is called only with --apply and an OPENAI_API_KEY in the environment (for example
 * `node --env-file=.secrets-cache/out/functions.env ...`, which also carries AI_EVENTS_ENABLED); --no-ai forces the rule.
 * The key is never printed. Spend goes to the company's AI budget like the trigger's (about $0.0001 an event).
 *
 * Writes only `pointsValue` and `pointsSource` on the listed events. Triggers this fires: `assignEventPointsOnWrite`
 * (a no-op unless the event ends in the "fallback" state, when it asks Dipbot once more), `onEventChanged` and
 * `calendarInviteOnEventUpdated` (both ignore points: no change log entry, push, email or calendar update).
 * Undo restores the recorded values on events whose points are still exactly what this run wrote.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { assignEventPoints } from "../functions/src/modules/ai/application/eventPoints";
import { eventPointsDeps } from "../functions/src/modules/ai/transport/pointsTrigger";
import { secretPresent } from "../functions/src/modules/ai/infrastructure/aiConfig";

const requireFromFunctions = createRequire(new URL("../functions/package.json", import.meta.url));
const { initializeApp } = requireFromFunctions("firebase-admin/app") as typeof import("firebase-admin/app");
const { getFirestore, Timestamp } = requireFromFunctions("firebase-admin/firestore") as typeof import("firebase-admin/firestore");

interface Args { project: string; company?: string; apply: boolean; noAi: boolean; manifest?: string; undo?: string }

export function parseArgs(argv: string[]): Args {
  const out: Args = { project: "", apply: false, noAi: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const value = () => { const v = argv[++i]; if (!v || v.startsWith("--")) throw new Error(`${arg} needs a value`); return v; };
    if (arg === "--apply") out.apply = true;
    else if (arg === "--no-ai") out.noAi = true;
    else if (arg === "--project") out.project = value();
    else if (arg === "--company") out.company = value();
    else if (arg === "--manifest") out.manifest = value();
    else if (arg === "--undo") out.undo = value();
    else throw new Error(`unknown argument ${arg}`);
  }
  if (!out.project) throw new Error("--project is required");
  if (!out.undo && !out.company) throw new Error("--company is required");
  return out;
}

interface Entry { path: string; title: string; before: { pointsValue: number; pointsSource: string | null }; after: { pointsValue: number; pointsSource: string } | null; outcome: string }
interface Manifest { project: string; companyId: string; script: string; startedAt: string; entries: Entry[] }

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const emulator = process.env.FIRESTORE_EMULATOR_HOST;
  console.log(`${args.apply ? "APPLY" : "DRY-RUN"} against ${emulator ? `emulator ${emulator}` : `LIVE project ${args.project}`}`);
  initializeApp({ projectId: args.project });
  const db = getFirestore();

  if (args.undo) {
    const manifest = JSON.parse(readFileSync(args.undo, "utf8")) as Manifest;
    if (manifest.project !== args.project) throw new Error(`manifest is for project ${manifest.project}`);
    for (const entry of manifest.entries.filter(e => e.after)) {
      const snap = await db.doc(entry.path).get();
      const same = snap.get("pointsValue") === entry.after!.pointsValue && snap.get("pointsSource") === entry.after!.pointsSource;
      console.log(`${same ? "restore" : "changed, skip"} ${entry.path} "${entry.title}" ${entry.after!.pointsValue} -> ${entry.before.pointsValue}`);
      if (!same || !args.apply) continue;
      const { FieldValue } = requireFromFunctions("firebase-admin/firestore") as typeof import("firebase-admin/firestore");
      await db.doc(entry.path).update({ pointsValue: entry.before.pointsValue, pointsSource: entry.before.pointsSource ?? FieldValue.delete() });
    }
    return;
  }

  const companyId = args.company!;
  const company = await db.doc(`companies/${companyId}`).get();
  if (!company.exists) throw new Error("company missing");
  console.log(`company "${company.get("name")}" (${companyId})`);

  const openaiKey = args.noAi ? undefined : process.env.OPENAI_API_KEY;
  if (args.apply && !args.noAi && !secretPresent(openaiKey)) console.log("No OPENAI_API_KEY in the environment: the rule sets every value (source fallback).");
  const deps = eventPointsDeps(secretPresent(openaiKey) ? openaiKey : undefined, args.noAi ? { ...process.env, AI_EVENT_POINTS_ENABLED: "false" } : process.env);
  if (args.apply) console.log(`Dipbot ${deps.settings.eventPoints?.enabled ? `on (${deps.model})` : "off: rule values only"}`);

  const now = new Date();
  const snap = await db.collection(`companies/${companyId}/events`).where("startTime", ">", Timestamp.fromDate(now)).get();
  const manifest: Manifest = { project: args.project, companyId, script: "gcp/scripts/backfill-event-points.ts", startedAt: now.toISOString(), entries: [] };
  let changed = 0;
  for (const doc of snap.docs.sort((a, b) => a.get("startTime").toMillis() - b.get("startTime").toMillis())) {
    const before = { pointsValue: Number(doc.get("pointsValue") ?? 0), pointsSource: (doc.get("pointsSource") as string | undefined) ?? null };
    const title = String(doc.get("title") ?? "");
    const when = (doc.get("startTime") as InstanceType<typeof Timestamp>).toDate().toISOString().slice(0, 16);
    const outcome = await assignEventPoints(deps, companyId, doc.id, { includeUnassigned: true, dryRun: !args.apply });
    if (outcome.kind === "skipped") {
      console.log(`skip      ${when} "${title}" (${outcome.reason}; ${before.pointsValue} pts, ${before.pointsSource ?? "no source"})`);
      manifest.entries.push({ path: doc.ref.path, title, before, after: null, outcome: outcome.reason });
      continue;
    }
    changed += 1;
    console.log(`${args.apply ? "assigned " : "would set"} ${when} "${title}" ${before.pointsValue} -> ${outcome.value} (${args.apply ? outcome.source : "rule; Dipbot decides on apply"}, rule ${outcome.rule})`);
    manifest.entries.push({ path: doc.ref.path, title, before, after: args.apply ? { pointsValue: outcome.value, pointsSource: outcome.source } : null, outcome: outcome.detail });
  }
  console.log(`${snap.size} upcoming events, ${changed} ${args.apply ? "assigned" : "to assign"}.`);
  if (args.apply) {
    const path = args.manifest ?? `seed-manifests/backfill-event-points-${now.toISOString().replace(/[:.]/g, "-")}.json`;
    if (!args.manifest) mkdirSync("seed-manifests", { recursive: true });
    if (existsSync(path)) throw new Error(`${path} exists`);
    writeFileSync(path, JSON.stringify(manifest, null, 1));
    console.log(`manifest ${path}`);
  }
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop()!)) {
  main().catch((error) => { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; });
}
