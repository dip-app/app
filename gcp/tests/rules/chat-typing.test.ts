import { before, after, test } from "node:test";
import { readFileSync } from "node:fs";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { Timestamp, setDoc, doc, collection, query, limit, getDocs, updateDoc, deleteDoc, getDoc } from "firebase/firestore";

// Typing indicator in the activity chat: one short-lived document per member per event.
let env: RulesTestEnvironment;
const company = "typing-alpha";
const other = "typing-beta";
const HOUR = 3_600_000;
const db = (uid: string, verified = true) => env.authenticatedContext(uid, { email_verified: verified }).firestore();
const profile = (c: string, name: string) => ({ companyId: c, role: "member", displayName: `Name ${name}`, avatarId: `avatar-${name}` });
const event = (status: string, startOffset: number, endOffset: number, c = company) => ({
  companyId: c, title: "Run", status, startTime: Timestamp.fromMillis(Date.now() + startOffset),
  endTime: Timestamp.fromMillis(Date.now() + endOffset), attendeeCount: 2, capacity: 10, revision: 1,
});
const rsvp = (userId: string, status: string, eventId: string, c = company) => ({ companyId: c, eventId, userId, status });
const typingPath = (eventId = "open", c = company) => `companies/${c}/events/${eventId}/typing`;
const soon = (ms = 5000) => Timestamp.fromMillis(Date.now() + ms);
const typing = (uid: string, overrides: Record<string, unknown> = {}, eventId = "open", c = company) => ({
  companyId: c, eventId, userId: uid, name: `Name ${uid}`, expiresAt: soon(), ...overrides,
});

before(async () => {
  env = await initializeTestEnvironment({ projectId: "demo-dip", firestore: {
    host: "127.0.0.1", port: 8080, rules: readFileSync("gcp/firestore.rules", "utf8"),
  }});
  await env.withSecurityRulesDisabled(async (context) => {
    const store = context.firestore();
    for (const [uid, c] of [["going", company], ["coworker", company], ["left", company], ["bystander", company], ["outsider", other]]) {
      await store.doc(`users/${uid}`).set(profile(c, uid));
    }
    for (const [eventId, data] of Object.entries({
      open: event("scheduled", 2 * HOUR, 3 * HOUR),
      cancelled: event("cancelled", 2 * HOUR, 3 * HOUR),
      recent: event("scheduled", -5 * HOUR, -2 * HOUR), // ended 2 h ago: chat still open
      closed: event("scheduled", -30 * HOUR, -26 * HOUR), // ended 26 h ago: chat closed
    })) {
      await store.doc(`companies/${company}/events/${eventId}`).set(data);
      await store.doc(`companies/${company}/events/${eventId}/rsvps/going`).set(rsvp("going", "going", eventId));
    }
    await store.doc(`companies/${company}/events/open/rsvps/coworker`).set(rsvp("coworker", "going", "open"));
    await store.doc(`companies/${company}/events/open/rsvps/left`).set(rsvp("left", "cancelled", "open"));
    await store.doc(`companies/${other}/events/x`).set(event("scheduled", 2 * HOUR, 3 * HOUR, other));
    await store.doc(`companies/${other}/events/x/rsvps/outsider`).set(rsvp("outsider", "going", "x", other));
    // Someone else is typing; "going" left a document behind in the closed chat.
    await store.doc(`${typingPath()}/coworker`).set(typing("coworker"));
    await store.doc(`${typingPath("closed")}/going`).set(typing("going", {}, "closed"));
  });
});
after(async () => { await env?.cleanup(); });

test("a going participant writes, refreshes and clears their own typing document and reads others", async () => {
  const client = db("going");
  const ref = doc(client, `${typingPath()}/going`);
  await assertSucceeds(setDoc(ref, typing("going")));
  await assertSucceeds(updateDoc(ref, { expiresAt: soon(8000) }));
  await assertSucceeds(setDoc(ref, typing("going", { expiresAt: soon(3000) })));
  await assertSucceeds(getDoc(doc(client, `${typingPath()}/coworker`)));
  await assertSucceeds(getDocs(query(collection(client, typingPath()), limit(50))));
  await assertSucceeds(deleteDoc(ref));
});

test("list queries must be bounded to at most 50", async () => {
  await assertFails(getDocs(collection(db("going"), typingPath())));
  await assertFails(getDocs(query(collection(db("going"), typingPath()), limit(51))));
});

test("signed-out, unverified, other-company, non-participant and cancelled-RSVP callers are denied", async () => {
  const anonymous = env.unauthenticatedContext().firestore();
  for (const [client, uid] of [[anonymous, "going"], [db("going", false), "going"], [db("outsider"), "outsider"],
    [db("bystander"), "bystander"], [db("left"), "left"]] as const) {
    await assertFails(getDocs(query(collection(client, typingPath()), limit(10))));
    await assertFails(getDoc(doc(client, `${typingPath()}/coworker`)));
    await assertFails(setDoc(doc(client, `${typingPath()}/${uid}`), typing(uid)));
  }
  // The outsider's own going RSVP elsewhere does not open this company's typing documents.
  await assertFails(setDoc(doc(db("outsider"), `${typingPath("x", other)}/outsider`), { ...typing("outsider", {}, "x"), companyId: company }));
});

test("nobody writes or deletes a typing document for someone else", async () => {
  const client = db("going");
  await assertFails(setDoc(doc(client, `${typingPath()}/coworker`), typing("coworker")));
  await assertFails(setDoc(doc(client, `${typingPath()}/coworker`), typing("going")));
  await assertFails(setDoc(doc(client, `${typingPath()}/going`), typing("coworker")));
  await assertFails(updateDoc(doc(client, `${typingPath()}/coworker`), { expiresAt: soon() }));
  await assertFails(deleteDoc(doc(client, `${typingPath()}/coworker`)));
});

test("name must match the profile; expiresAt must lie in the next 30 s; fields are exact", async () => {
  const ref = doc(db("going"), `${typingPath()}/going`);
  for (const patch of [{ name: "Someone else" }, { name: "" }, { name: 42 },
    { expiresAt: Timestamp.fromMillis(Date.now() - 3000) }, { expiresAt: soon(40_000) }, { expiresAt: soon(HOUR) },
    { expiresAt: Date.now() + 5000 }, { extra: true }, { companyId: other }, { eventId: "recent" }, { userId: "coworker" }]) {
    await assertFails(setDoc(ref, typing("going", patch)));
  }
  const { expiresAt: _omitted, ...missing } = typing("going");
  await assertFails(setDoc(ref, missing));
  const { name: _name, ...noName } = typing("going");
  await assertFails(setDoc(ref, noName));
  // An update may not push expiresAt beyond 30 s or add fields either.
  await assertSucceeds(setDoc(ref, typing("going")));
  await assertFails(updateDoc(ref, { expiresAt: soon(40_000) }));
  await assertFails(updateDoc(ref, { extra: true }));
  await assertFails(updateDoc(ref, { name: "Renamed" }));
});

test("typing closes with the chat, but the owner can still clear their document", async () => {
  const client = db("going");
  await assertFails(setDoc(doc(client, `${typingPath("cancelled")}/going`), typing("going", {}, "cancelled")));
  await assertFails(setDoc(doc(client, `${typingPath("closed")}/going`), typing("going", {}, "closed")));
  await assertFails(updateDoc(doc(client, `${typingPath("closed")}/going`), { expiresAt: soon() }));
  await assertSucceeds(setDoc(doc(client, `${typingPath("recent")}/going`), typing("going", {}, "recent")));
  await assertSucceeds(deleteDoc(doc(client, `${typingPath("closed")}/going`)));
  // A member whose RSVP was cancelled can still clear their own document.
  await assertSucceeds(deleteDoc(doc(db("left"), `${typingPath()}/left`)));
  await assertFails(deleteDoc(doc(db("outsider"), `${typingPath()}/outsider`)));
});
