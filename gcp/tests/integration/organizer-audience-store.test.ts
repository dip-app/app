import { strict as assert } from "node:assert";
import { createRequire } from "node:module";
import { before, test } from "node:test";
import { createEvent, updateEvent, type Caller } from "../../functions/src/modules/organizer/application/organizerCommands";
import { FirestoreOrganizerStore } from "../../functions/src/modules/organizer/infrastructure/firestoreOrganizerStore";

// Emulator-backed check of the server-owned `audience` field the Firestore organizer adapter writes (Security Rules and
// the app's feed query depend on it): ["all"] for a company-wide event, the teamIds for a team event, and rewritten on
// every update, so a legacy event without the field gains it on its next save.
//
// Run: firebase emulators:exec --project demo-dip --only firestore
//   "node --import tsx --test --test-concurrency=1 gcp/tests/integration/organizer-audience-store.test.ts"

const PROJECT = "demo-dip";
const HOST = process.env.FIRESTORE_EMULATOR_HOST;
if (!HOST || !/^(127\.0\.0\.1|localhost):[0-9]+$/.test(HOST)) throw new Error("Expected a local test emulator.");
if ((process.env.GCLOUD_PROJECT ?? PROJECT) !== PROJECT) throw new Error(`Refusing to run outside project ${PROJECT}.`);
const functionsRequire = createRequire(require.resolve("../../functions/package.json"));
const adminApp = functionsRequire("firebase-admin/app") as typeof import("firebase-admin/app");
const adminFirestore = functionsRequire("firebase-admin/firestore") as typeof import("firebase-admin/firestore");
const db = adminFirestore.getFirestore(adminApp.initializeApp({ projectId: PROJECT }, "organizer-audience"));
const store = new FirestoreOrganizerStore(db);

const C = "aud-store-co";
const admin: Caller = { uid: "aud-store-admin", emailVerified: true, signInProvider: "google.com" };
const now = new Date();
const clock = { now: () => now };
const start = new Date(now.getTime() + 7 * 86_400_000);
const draft = () => ({
  title: "Audience trivia", description: "Teams of four.", tagIds: ["aud-tag"], coverImageURL: "catalog://default/games",
  startTime: start.toISOString(), endTime: new Date(start.getTime() + 5_400_000).toISOString(),
  venue: { name: "Pub", address: "1 Main St", locality: "Pittsburgh, PA", latitude: 40.44, longitude: -79.99 },
  costCents: 0, costNote: "", capacity: 10, isOutdoor: false,
});
let seq = 0;
const requestId = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`;
const audienceOf = async (id: string) => (await db.doc(`companies/${C}/events/${id}`).get()).get("audience");

before(async () => {
  await db.doc(`users/${admin.uid}`).set({ companyId: C, role: "admin", displayName: "Admin" });
  await db.doc("tags/aud-tag").set({ name: "Games" });
  await db.doc(`companies/${C}/teams/team_eng`).set({ name: "Engineering", archived: false });
  await db.doc(`companies/${C}/teams/team_ops`).set({ name: "Ops", archived: false });
});

test("create writes audience ['all'] without teams and the teamIds with teams", async () => {
  await createEvent(store, admin, { contractVersion: 1, companyId: C, requestId: requestId(), event: draft() }, { eventId: () => "aud-all" }, clock);
  assert.deepEqual(await audienceOf("aud-all"), ["all"]);
  await createEvent(store, admin, { contractVersion: 1, companyId: C, requestId: requestId(), event: draft(), teamIds: ["team_ops", "team_eng"] },
    { eventId: () => "aud-team" }, clock);
  assert.deepEqual(await audienceOf("aud-team"), ["team_ops", "team_eng"]);
});

test("update rewrites audience from the teams after the write; a legacy event gains it", async () => {
  const update = (id: string, revision: number, extra: Record<string, unknown> = {}) => updateEvent(store, admin,
    { contractVersion: 1, companyId: C, eventId: id, expectedRevision: revision, event: draft(), status: "scheduled", ...extra }, clock);
  await update("aud-team", 1, { teamIds: [] });
  assert.deepEqual(await audienceOf("aud-team"), ["all"]);
  await update("aud-team", 2, { teamIds: ["team_eng"] });
  assert.deepEqual(await audienceOf("aud-team"), ["team_eng"]);
  // Absent teamIds keeps the teams, and the audience with them.
  await update("aud-team", 3);
  assert.deepEqual(await audienceOf("aud-team"), ["team_eng"]);
  // A legacy event written before team targeting (no teamIds, no audience).
  await db.doc(`companies/${C}/events/aud-all`).update({ audience: adminFirestore.FieldValue.delete(), teamIds: adminFirestore.FieldValue.delete() });
  await update("aud-all", 1);
  assert.deepEqual(await audienceOf("aud-all"), ["all"]);
});
