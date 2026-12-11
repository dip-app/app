import { before, after, test } from "node:test";
import { readFileSync } from "node:fs";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { Timestamp, collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";

// Mock reward redemptions: users/{uid}/rewardRedemptions/{rewardId}, owner-readable, written only by redeemRewardV1.
let env: RulesTestEnvironment;
const db = (uid: string, verified = true) => env.authenticatedContext(uid, { email_verified: verified }).firestore();
const path = "users/alice/rewardRedemptions/challenge-strava";
const record = () => ({ rewardId: "challenge-strava", code: "QG88C-0TP7S", redeemedAt: serverTimestamp() });

before(async () => {
  env = await initializeTestEnvironment({ projectId: "demo-dip", firestore: {
    host: "127.0.0.1", port: 8080, rules: readFileSync("gcp/firestore.rules", "utf8"),
  }});
  await env.withSecurityRulesDisabled(async (context) => {
    const store = context.firestore();
    await store.doc("users/alice").set({ companyId: "reward-alpha", role: "member", displayName: "Alice" });
    await store.doc("users/bob").set({ companyId: "reward-alpha", role: "member", displayName: "Bob" });
    await store.doc(path).set({ rewardId: "challenge-strava", code: "QG88C-0TP7S", redeemedAt: Timestamp.now() });
  });
});
after(async () => { await env?.cleanup(); });

test("owner can get their redemption, a missing one, and list their own", async () => {
  await assertSucceeds(getDoc(doc(db("alice"), path)));
  await assertSucceeds(getDoc(doc(db("alice"), "users/alice/rewardRedemptions/strava")));
  await assertSucceeds(getDocs(collection(db("alice"), "users/alice/rewardRedemptions")));
});

test("another member, an unverified owner and signed-out callers cannot read", async () => {
  const anonymous = env.unauthenticatedContext().firestore();
  for (const client of [db("bob"), db("alice", false), anonymous]) {
    await assertFails(getDoc(doc(client, path)));
    await assertFails(getDocs(collection(client, "users/alice/rewardRedemptions")));
  }
});

test("no client can create, update or delete a redemption, not even the owner", async () => {
  for (const client of [db("alice"), db("bob"), env.unauthenticatedContext().firestore()]) {
    await assertFails(setDoc(doc(client, "users/alice/rewardRedemptions/strava"), { ...record(), rewardId: "strava" }));
    await assertFails(setDoc(doc(client, path), record()));
    await assertFails(updateDoc(doc(client, path), { code: "AAAAA-AAAAA" }));
    await assertFails(deleteDoc(doc(client, path)));
  }
});
