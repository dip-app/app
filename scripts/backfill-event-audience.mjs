#!/usr/bin/env node
// One-off, idempotent backfill: companies/{c}/events/{e}.audience from teamIds (["all"] when it targets no teams).
// Security Rules gate member reads of team-targeted events on `audience`, and the app's feed filters
// `audience array-contains-any`, so an event without the field is missing from every member feed until this runs.
// createEventV1/updateEventV1 write the field from now on. DRY-RUN BY DEFAULT: nothing is written unless --apply.
//
//   node scripts/backfill-event-audience.mjs --project <PROJECT_ID>                      # report only
//   node scripts/backfill-event-audience.mjs --project <PROJECT_ID> --apply              # write audience
//   node scripts/backfill-event-audience.mjs --project <PROJECT_ID> --company <id> [--apply]   # one company
//
// Covers every company and every event status. An event whose `audience` disagrees with its teamIds is repaired too.
// Each write sets only `audience` (no revision/updatedBy bump, so no change-log entry or push) and is guarded by the
// document's update time: an event edited meanwhile is skipped and reported; rerun to pick it up.
// Credentials: Application Default Credentials (gcloud auth application-default login),
// or FIRESTORE_EMULATOR_HOST for a local emulator. Never commit credentials.
import { createRequire } from "node:module";

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => {
  const index = args.indexOf(name);
  const value = index >= 0 ? args[index + 1] : undefined;
  return value && !value.startsWith("--") ? value : undefined;
};
const project = option("--project");
const onlyCompany = option("--company");
if (!project || (flag("--company") && !onlyCompany)) {
  console.error("Usage: backfill-event-audience.mjs --project <PROJECT_ID> [--company <companyId>] [--apply]");
  process.exit(2);
}
const apply = flag("--apply");

const requireFromFunctions = createRequire(new URL("../gcp/functions/package.json", import.meta.url));
const { initializeApp, deleteApp } = requireFromFunctions("firebase-admin/app");
const { getFirestore } = requireFromFunctions("firebase-admin/firestore");

const target = process.env.FIRESTORE_EMULATOR_HOST ? `emulator ${process.env.FIRESTORE_EMULATOR_HOST}` : `LIVE project ${project}`;
console.log(`${apply ? "APPLY" : "DRY-RUN"} against ${target}${onlyCompany ? ` (company ${onlyCompany})` : ""}`);

const app = initializeApp({ projectId: project });
const db = getFirestore(app);

const PAGE = 300;          // events read per page
const BATCH_LIMIT = 400;   // writes per batch (Firestore allows 500)

/** Same rule as gcp/functions/src/modules/organizer/domain/eventAudience.ts. */
function audienceFor(teamIds) {
  const ids = Array.isArray(teamIds) ? teamIds.filter((id) => typeof id === "string" && id !== "") : [];
  return ids.length > 0 ? ids : ["all"];
}
const same = (a, b) => Array.isArray(a) && a.length === b.length && a.every((value, index) => value === b[index]);

const counts = { companies: 0, events: 0, ok: 0, missing: 0, mismatched: 0, teamTargeted: 0, written: 0, skippedChanged: 0 };

async function writeOne(item) {
  try {
    await item.ref.update({ audience: item.audience }, { lastUpdateTime: item.updateTime });
    counts.written += 1;
  } catch (error) {
    if (error?.code === 9 || error?.code === 5 || /FAILED_PRECONDITION|NOT_FOUND/i.test(String(error?.message))) {
      counts.skippedChanged += 1;
      console.log(`SKIPPED   ${item.ref.path} (changed or deleted since it was read; rerun to pick it up)`);
    } else throw error;
  }
}

async function flush(pending) {
  if (pending.length === 0) return;
  const batch = db.batch();
  for (const item of pending) batch.update(item.ref, { audience: item.audience }, { lastUpdateTime: item.updateTime });
  try {
    await batch.commit();
    counts.written += pending.length;
  } catch {
    // A batch is atomic, so a failed update-time precondition wrote nothing: retry one by one so only the changed event is skipped.
    for (const item of pending) await writeOne(item);
  }
}

const companyIds = onlyCompany ? [onlyCompany] : (await db.collection("companies").listDocuments()).map((ref) => ref.id);
for (const companyId of companyIds) {
  counts.companies += 1;
  const perCompany = { events: 0, changes: 0 };
  let pending = [];
  let last = null;
  for (;;) {
    let query = db.collection("companies").doc(companyId).collection("events").orderBy("__name__").limit(PAGE);
    if (last) query = query.startAfter(last);
    const page = await query.get();
    if (page.empty) break;
    for (const doc of page.docs) {
      counts.events += 1; perCompany.events += 1;
      const audience = audienceFor(doc.get("teamIds"));
      if (audience[0] !== "all") counts.teamTargeted += 1;
      const current = doc.get("audience");
      if (same(current, audience)) { counts.ok += 1; continue; }
      if (current === undefined) counts.missing += 1; else counts.mismatched += 1;
      perCompany.changes += 1;
      console.log(`${current === undefined ? "missing" : "mismatch"}  ${doc.ref.path} -> ${JSON.stringify(audience)}${current === undefined ? "" : ` (was ${JSON.stringify(current)})`}`);
      if (!apply) continue;
      pending.push({ ref: doc.ref, audience, updateTime: doc.updateTime });
      if (pending.length >= BATCH_LIMIT) { await flush(pending); pending = []; }
    }
    last = page.docs[page.docs.length - 1];
    if (page.size < PAGE) break;
  }
  await flush(pending);
  console.log(`company   ${companyId}: ${perCompany.events} events, ${perCompany.changes} to ${apply ? "write" : "fix"}`);
}

console.log(`\nSUMMARY ${JSON.stringify(counts)}`);
if (!apply && counts.missing + counts.mismatched > 0) console.log("Dry run only: rerun with --apply to write audience.");
await deleteApp(app);
