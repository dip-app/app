import { before, after, test } from "node:test";
import { readFileSync } from "node:fs";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { Timestamp, serverTimestamp, setDoc, doc, collection, query, limit, getDocs, updateDoc, deleteDoc, getDoc } from "firebase/firestore";

// Chat reactions (heart, thumbs up) on chat messages and on album photos shown in the chat.
let env: RulesTestEnvironment;
const company = "react-alpha";
const other = "react-beta";
const HOUR = 3_600_000;
const db = (uid: string, verified = true) => env.authenticatedContext(uid, { email_verified: verified }).firestore();
const profile = (c: string, name: string) => ({ companyId: c, role: "member", displayName: name, avatarId: `avatar-${name}` });
const event = (status: string, startOffset: number, endOffset: number, c = company) => ({
  companyId: c, title: "Run", status, startTime: Timestamp.fromMillis(Date.now() + startOffset),
  endTime: Timestamp.fromMillis(Date.now() + endOffset), attendeeCount: 2, capacity: 10, revision: 1,
});
const rsvp = (userId: string, status: string, eventId: string, c = company) => ({ companyId: c, eventId, userId, status });
const reactions = (eventId = "open", c = company) => `companies/${c}/events/${eventId}/chatReactions`;
const reaction = (uid: string, targetId = "msg-seeded", overrides: Record<string, unknown> = {}, eventId = "open",
  targetType = "message") => ({
  companyId: company, eventId, targetType, targetId, userId: uid, kind: "heart", createdAt: serverTimestamp(), ...overrides,
});
const rid = (uid: string, targetId = "msg-seeded", targetType = "message") => `${targetType}_${targetId}_${uid}`;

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
      past: event("scheduled", -75 * HOUR, -72 * HOUR), // ended 3 days ago: chat closed, album still open
    })) {
      await store.doc(`companies/${company}/events/${eventId}`).set(data);
      await store.doc(`companies/${company}/events/${eventId}/rsvps/going`).set(rsvp("going", "going", eventId));
      await store.doc(`companies/${company}/events/${eventId}/messages/msg-seeded`).set({
        companyId: company, eventId, authorId: "coworker", authorName: "coworker", authorAvatarId: "avatar-coworker",
        text: "Hello", createdAt: Timestamp.now(),
      });
    }
    await store.doc(`companies/${company}/events/open/rsvps/coworker`).set(rsvp("coworker", "going", "open"));
    await store.doc(`companies/${company}/events/open/rsvps/left`).set(rsvp("left", "cancelled", "open"));
    await store.doc(`companies/${company}/events/recent/photos/coworker_0`).set({
      companyId: company, eventId: "recent", uploaderId: "coworker", createdAt: Timestamp.now(),
    });
    for (const eventId of ["past", "open", "cancelled"]) {
      await store.doc(`companies/${company}/events/${eventId}/photos/coworker_0`).set({
        companyId: company, eventId, uploaderId: "coworker", createdAt: Timestamp.now(),
      });
    }
    await store.doc(`companies/${other}/events/x`).set(event("scheduled", 2 * HOUR, 3 * HOUR, other));
    await store.doc(`companies/${other}/events/x/rsvps/outsider`).set(rsvp("outsider", "going", "x", other));
    await store.doc(`companies/${other}/events/x/messages/msg-seeded`).set({ companyId: other, eventId: "x", authorId: "outsider", text: "Hi" });
    // A reaction someone else already holds.
    await store.doc(`${reactions()}/${rid("coworker")}`).set({ ...reaction("coworker"), createdAt: Timestamp.now() });
  });
});
after(async () => { await env?.cleanup(); });

test("a going participant reacts to a message, reads reactions, changes the kind and removes it", async () => {
  const client = db("going");
  const ref = doc(client, `${reactions()}/${rid("going")}`);
  await assertSucceeds(setDoc(ref, reaction("going")));
  await assertSucceeds(getDocs(query(collection(client, reactions()), limit(500))));
  await assertSucceeds(getDoc(doc(client, `${reactions()}/${rid("coworker")}`)));
  await assertSucceeds(updateDoc(ref, { kind: "thumbs_up" }));
  await assertSucceeds(deleteDoc(ref));
  // Again after removal: one reaction per person per item, re-creatable.
  await assertSucceeds(setDoc(ref, reaction("going", "msg-seeded", { kind: "thumbs_up" })));
});

test("a going participant reacts to an album photo while the post-event chat is open", async () => {
  const ref = doc(db("going"), `${reactions("recent")}/${rid("going", "coworker_0", "photo")}`);
  await assertSucceeds(setDoc(ref, reaction("going", "coworker_0", {}, "recent", "photo")));
  await assertSucceeds(updateDoc(ref, { kind: "thumbs_up" }));
  // A photo that does not exist, or a photo ID sent as a message target, is denied.
  await assertFails(setDoc(doc(db("going"), `${reactions("recent")}/${rid("going", "missing_0", "photo")}`),
    reaction("going", "missing_0", {}, "recent", "photo")));
  await assertFails(setDoc(doc(db("going"), `${reactions("recent")}/${rid("going", "coworker_0")}`),
    reaction("going", "coworker_0", {}, "recent")));
});

test("list queries must be bounded to at most 500", async () => {
  await assertFails(getDocs(collection(db("going"), reactions())));
  await assertFails(getDocs(query(collection(db("going"), reactions()), limit(501))));
});

test("signed-out, unverified, other-company, non-participant and cancelled-RSVP callers are denied", async () => {
  const anonymous = env.unauthenticatedContext().firestore();
  for (const [client, uid] of [[anonymous, "going"], [db("going", false), "going"], [db("outsider"), "outsider"],
    [db("bystander"), "bystander"], [db("left"), "left"]] as const) {
    await assertFails(getDocs(query(collection(client, reactions()), limit(10))));
    await assertFails(getDoc(doc(client, `${reactions()}/${rid("coworker")}`)));
    await assertFails(setDoc(doc(client, `${reactions()}/${rid(uid)}`), reaction(uid)));
  }
  // The outsider's own going RSVP elsewhere does not open this company's reactions.
  await assertFails(setDoc(doc(db("outsider"), `${reactions("x", other)}/${rid("outsider")}`),
    { ...reaction("outsider", "msg-seeded", {}, "x"), companyId: company }));
});

test("nobody reacts for someone else or edits or removes another person's reaction", async () => {
  const client = db("going");
  await assertFails(setDoc(doc(client, `${reactions()}/${rid("coworker")}`), reaction("coworker")));
  await assertFails(setDoc(doc(client, `${reactions()}/${rid("going")}`), reaction("coworker")));
  // An ID that does not name the caller, the target or its type.
  await assertFails(setDoc(doc(client, `${reactions()}/${rid("coworker")}`), reaction("going")));
  await assertFails(setDoc(doc(client, `${reactions()}/message_other_going`), reaction("going")));
  await assertFails(setDoc(doc(client, `${reactions()}/photo_msg-seeded_going`), reaction("going")));
  await assertFails(updateDoc(doc(client, `${reactions()}/${rid("coworker")}`), { kind: "thumbs_up" }));
  await assertFails(deleteDoc(doc(client, `${reactions()}/${rid("coworker")}`)));
});

test("fields, kind, timestamp and target are validated; updates may change only the kind", async () => {
  const client = db("coworker");
  const ref = doc(client, `${reactions()}/${rid("coworker", "msg-other")}`);
  // Target message does not exist.
  await assertFails(setDoc(ref, reaction("coworker", "msg-other")));
  const fresh = doc(client, `${reactions()}/message_msg-seeded_coworker`);
  for (const patch of [{ kind: "laugh" }, { kind: "" }, { createdAt: Timestamp.fromMillis(0) }, { extra: true },
    { companyId: other }, { eventId: "recent" }, { targetType: "event" }]) {
    await assertFails(setDoc(doc(db("going"), `${reactions()}/${rid("going")}`), reaction("going", "msg-seeded", patch)));
  }
  const { createdAt: _omitted, ...missing } = reaction("going");
  await assertFails(setDoc(doc(db("going"), `${reactions()}/${rid("going")}`), missing));
  // The seeded coworker reaction exists: updates of anything but kind are denied.
  await assertFails(updateDoc(fresh, { createdAt: serverTimestamp() }));
  await assertFails(updateDoc(fresh, { kind: "laugh" }));
  await assertFails(updateDoc(fresh, { userId: "going" }));
  await assertSucceeds(updateDoc(fresh, { kind: "thumbs_up" }));
});

test("reactions close with the chat: cancelled events and 24 h after the end", async () => {
  const client = db("going");
  await assertFails(setDoc(doc(client, `${reactions("cancelled")}/${rid("going")}`), reaction("going", "msg-seeded", {}, "cancelled")));
  await assertFails(setDoc(doc(client, `${reactions("closed")}/${rid("going")}`), reaction("going", "msg-seeded", {}, "closed")));
  await assertSucceeds(setDoc(doc(client, `${reactions("recent")}/${rid("going")}`), reaction("going", "msg-seeded", {}, "recent")));
  // History stays readable after the chat closed.
  await assertSucceeds(getDocs(query(collection(client, reactions("closed")), limit(100))));
});

test("album photo hearts outlive the chat: allowed on an event that ended 3 days ago, denied before the start", async () => {
  const client = db("going");
  const photo = doc(client, `${reactions("past")}/${rid("going", "coworker_0", "photo")}`);
  await assertSucceeds(setDoc(photo, reaction("going", "coworker_0", {}, "past", "photo")));
  await assertSucceeds(updateDoc(photo, { kind: "thumbs_up" }));
  await assertSucceeds(deleteDoc(photo));
  // A message reaction on the same event is denied: the chat closed 24 h after the end.
  await assertFails(setDoc(doc(client, `${reactions("past")}/${rid("going")}`), reaction("going", "msg-seeded", {}, "past")));
  // Before the event starts the album is not open.
  await assertFails(setDoc(doc(client, `${reactions("open")}/${rid("going", "coworker_0", "photo")}`),
    reaction("going", "coworker_0", {}, "open", "photo")));
  // Cancelled events stay closed for photos too.
  await assertFails(setDoc(doc(client, `${reactions("cancelled")}/${rid("going", "coworker_0", "photo")}`),
    reaction("going", "coworker_0", {}, "cancelled", "photo")));
});

test("an existing message reaction can no longer be changed or removed once the chat closed", async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await context.firestore().doc(`${reactions("past")}/${rid("going")}`).set({ ...reaction("going", "msg-seeded", {}, "past"), createdAt: Timestamp.now() });
  });
  const ref = doc(db("going"), `${reactions("past")}/${rid("going")}`);
  await assertFails(updateDoc(ref, { kind: "thumbs_up" }));
  await assertFails(deleteDoc(ref));
});
