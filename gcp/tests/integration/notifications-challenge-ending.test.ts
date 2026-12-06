import { strict as assert } from "node:assert";
import { createRequire } from "node:module";
import { after, before, beforeEach, describe, test } from "node:test";
import { FirestoreThemes } from "../../functions/src/modules/notifications/infrastructure/firestoreThemes";

// Emulator-backed test of the "Challenge ends tomorrow" reads (FirestoreThemes.endingBetween, submittedAmong).
// Run: firebase emulators:exec --project demo-dip --only firestore "node --import tsx --test --test-concurrency=1 gcp/tests/integration/notifications-challenge-ending.test.ts"

const PROJECT = "demo-dip";
const HOST = process.env.FIRESTORE_EMULATOR_HOST;
if (!HOST || !/^(127\.0\.0\.1|localhost):\d+$/.test(HOST)) throw new Error("Expected a local Firestore emulator.");
if ((process.env.GCLOUD_PROJECT ?? PROJECT) !== PROJECT) throw new Error(`Refusing to run outside project ${PROJECT}.`);
process.env.GCLOUD_PROJECT = PROJECT;

const functionsRequire = createRequire(require.resolve("../../functions/package.json"));
const { initializeApp, deleteApp, getApps } = functionsRequire("firebase-admin/app") as typeof import("firebase-admin/app");
const { getFirestore, Timestamp } = functionsRequire("firebase-admin/firestore") as typeof import("firebase-admin/firestore");

let app: ReturnType<typeof initializeApp>;
let db: ReturnType<typeof getFirestore>;

before(() => {
  app = getApps()[0] ?? initializeApp({ projectId: PROJECT });
  db = getFirestore(app);
});
after(async () => { await deleteApp(app); });
beforeEach(async () => {
  const response = await fetch(`http://${HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: "DELETE" });
  assert.ok(response.ok, `emulator reset failed: ${response.status}`);
});

const challenge = (companyId: string, id: string, end: string, extra: Record<string, unknown> = {}) =>
  db.collection("companies").doc(companyId).collection("challenges").doc(id).set({
    companyId, title: `Theme ${id}`, type: "weekly", startDate: Timestamp.fromDate(new Date("2026-11-09T05:00:00Z")),
    endDate: Timestamp.fromDate(new Date(end)), pointsReward: 50, ...extra,
  });

describe("FirestoreThemes (challenge ending)", () => {
  test("endingBetween returns weekly challenges of every company whose end is in (from, to]", async () => {
    await challenge("c1", "w1", "2026-11-16T05:00:00Z");
    await challenge("c2", "w2", "2026-11-17T05:00:00Z");
    await challenge("c1", "late", "2026-11-20T05:00:00Z");
    await challenge("c1", "other", "2026-11-16T05:00:00Z", { type: "monthly" });
    await challenge("c1", "spoofed", "2026-11-16T05:00:00Z", { companyId: "c9" });
    const found = await new FirestoreThemes(db).endingBetween(new Date("2026-11-14T15:00:00Z"), new Date("2026-11-17T15:00:00Z"));
    assert.deepEqual(found.map((theme) => `${theme.companyId}/${theme.challengeId}`), ["c1/w1", "c2/w2"]);
    assert.equal(found[0]!.pointsReward, 50);
    assert.equal(found[0]!.title, "Theme w1");
    // The shared shape check (refactored out of startedBetween) still serves the weekly theme job.
    const started = await new FirestoreThemes(db).startedBetween(new Date("2026-11-09T00:00:00Z"), new Date("2026-11-09T06:00:00Z"));
    assert.deepEqual(started.map((theme) => theme.challengeId).sort(), ["late", "w1", "w2"]);
  });

  test("submittedAmong finds submissions of any status by their deterministic id", async () => {
    await challenge("c1", "w1", "2026-11-16T05:00:00Z");
    const submissions = db.collection("companies").doc("c1").collection("challenges").doc("w1").collection("submissions");
    await submissions.doc("w1_u1").set({ userId: "u1", status: "submitted" });
    await submissions.doc("w1_u3").set({ userId: "u3", status: "rejected" });
    // A submission to another challenge does not count.
    await db.collection("companies").doc("c1").collection("challenges").doc("w0").collection("submissions").doc("w0_u2").set({ userId: "u2" });
    const done = await new FirestoreThemes(db).submittedAmong("c1", "w1", ["u1", "u2", "u3", "u4"]);
    assert.deepEqual([...done].sort(), ["u1", "u3"]);
    assert.deepEqual([...await new FirestoreThemes(db).submittedAmong("c1", "w1", [])], []);
  });
});
