import { strict as assert } from "node:assert";
import { test } from "node:test";
import { setRsvp } from "../../functions/src/modules/participation/application/setRsvp";
import type { Document, ParticipationIdentity, ParticipationStore, ParticipationTransaction } from "../../functions/src/modules/participation/application/ports";
import { ParticipationError } from "../../functions/src/modules/participation/domain/errors";
import { parseRequest } from "../../functions/src/modules/participation/domain/request";
import { handleSetRsvp } from "../../functions/src/modules/participation/transport/setRsvpV1";

const now = () => new Date("2030-01-01T12:00:00Z");
const request = { contractVersion: 1, companyId: "alpha", eventId: "event", status: "going" };
const identity = (uid = "a"): ParticipationIdentity => ({ uid, emailVerified: true, signInProvider: "google.com" });
const tick = () => new Promise<void>(resolve => setImmediate(resolve));

// Optimistic transaction double. Real Firestore/SDK evidence lives in integration tests.
class Store implements ParticipationStore {
  docs = new Map<string, { data: Document; version: number }>();
  reads: string[] = [];
  writes = 0;
  private version = 0;
  seed(path: string, data: Document) { this.docs.set(path, { data: structuredClone(data), version: ++this.version }); }
  get(path: string) { return this.docs.get(path)?.data; }
  async runTransaction<T>(work: (tx: ParticipationTransaction) => Promise<T>): Promise<T> {
    for (let attempt = 0; attempt < 20; attempt++) {
      const seen = new Map<string, number>();
      const pending: [string, Document, boolean][] = [];
      const read = async (path: string) => {
        await tick(); this.reads.push(path);
        const entry = this.docs.get(path); seen.set(path, entry?.version ?? 0);
        return entry ? structuredClone(entry.data) : null;
      };
      const event = (c: string, e: string) => `companies/${c}/events/${e}`;
      const rsvp = (c: string, e: string, u: string) => `${event(c,e)}/rsvps/${u}`;
      const tx: ParticipationTransaction = {
        getMember: u => read(`users/${u}`), getEvent: (c,e) => read(event(c,e)), getRsvp: (c,e,u) => read(rsvp(c,e,u)),
        createRsvp: (c,e,u,data) => { pending.push([rsvp(c,e,u), { ...data, createdAt: "SERVER_TIME" }, true]); },
        updateRsvp: (c,e,u,data) => { pending.push([rsvp(c,e,u), data, false]); },
        setCount: (c,e,count) => { pending.push([event(c,e), { attendeeCount: count }, false]); },
      };
      const result = await work(tx); await tick();
      if ([...seen].some(([p,v]) => (this.docs.get(p)?.version ?? 0) !== v)) continue;
      for (const [path,data,create] of pending) {
        assert.equal(create ? this.docs.has(path) : !this.docs.has(path), false);
        this.seed(path, create ? data : { ...this.get(path), ...data }); this.writes++;
      }
      return result;
    }
    throw new Error("test transaction contention");
  }
}
const eventPath = "companies/alpha/events/event";
const rsvpPath = `${eventPath}/rsvps/a`;
function fixture(overrides: Document = {}) {
  const store = new Store();
  for (const uid of ["a", "b"]) store.seed(`users/${uid}`, {
    companyId: "alpha", role: "member", displayName: `Member ${uid}`, avatarId: "avatar", department: "Engineering", pointsBalance: 10,
  });
  store.seed(eventPath, { companyId: "alpha", status: "scheduled", startTime: new Date("2030-01-02T12:00:00Z"), capacity: 2, attendeeCount: 0, ...overrides });
  return store;
}
async function rejected(p: Promise<unknown>, code: string, reason?: string) {
  await assert.rejects(p, (error: unknown) => {
    assert.ok(error instanceof ParticipationError); assert.equal(error.code, code);
    if (reason) assert.equal(error.reason, reason);
    return true;
  });
}
const call = (s: Store, status = "going", uid = "a") => setRsvp(s, identity(uid), { ...request, status }, now);

test("first join, retry, cancel, retry and rejoin preserve one trusted RSVP and count", async () => {
  const store = fixture();
  assert.deepEqual(await call(store), { contractVersion: 1, eventId: "event", status: "going", attendeeCount: 1 });
  const original = structuredClone(store.get(rsvpPath));
  assert.deepEqual(original, { companyId: "alpha", eventId: "event", userId: "a", userName: "Member a", userAvatarId: "avatar", userDepartment: "Engineering", userJobTitle: "", status: "going", checkedIn: false, checkedInAt: null, createdAt: "SERVER_TIME", eventStartTime: new Date("2030-01-02T12:00:00Z") });
  const writes = store.writes; await call(store); assert.equal(store.writes, writes);
  assert.equal((await call(store, "cancelled")).attendeeCount, 0);
  const cancelledWrites = store.writes; await call(store, "cancelled"); assert.equal(store.writes, cancelledWrites);
  store.seed("users/a", { ...store.get("users/a"), displayName: "Changed" });
  assert.equal((await call(store)).attendeeCount, 1);
  assert.deepEqual(store.get(rsvpPath), original);
  assert.equal(store.get("users/a")?.pointsBalance, 10);
});

test("cancel without a previous join retains a cancelled row without decrementing", async () => {
  const store = fixture(); await call(store, "cancelled");
  assert.equal(store.get(rsvpPath)?.status, "cancelled");
  assert.equal(store.get(eventPath)?.attendeeCount, 0);
});

test("every four-step join/leave sequence matches the attendee model", async () => {
  const actions = [
    { uid: "a", status: "going" },
    { uid: "a", status: "cancelled" },
    { uid: "b", status: "going" },
    { uid: "b", status: "cancelled" },
  ] as const;
  const sequenceLength = 4;
  for (const capacity of [1, 2]) {
    for (let sequence = 0; sequence < actions.length ** sequenceLength; sequence++) {
      const store = fixture({ capacity });
      const attendees = new Set<string>();
      const history: string[] = [];
      for (let step = 0; step < sequenceLength; step++) {
        const actionIndex = Math.floor(sequence / actions.length ** step) % actions.length;
        const { uid, status } = actions[actionIndex]!;
        history.push(`${uid}:${status}`);
        const context = `capacity ${capacity}, ${history.join(" → ")}`;
        const seated = attendees.has(uid);
        if (status === "going" && !seated && attendees.size === capacity) {
          const writes = store.writes;
          await rejected(call(store, status, uid), "resource-exhausted", "EVENT_FULL");
          assert.equal(store.writes, writes, context);
        } else {
          if (status === "going") attendees.add(uid);
          else attendees.delete(uid);
          const result = await call(store, status, uid);
          assert.equal(result.attendeeCount, attendees.size, context);

          const writes = store.writes;
          assert.deepEqual(await call(store, status, uid), result, context);
          assert.equal(store.writes, writes, context);
        }
        assert.equal(store.get(eventPath)?.attendeeCount, attendees.size, context);
        for (const member of ["a", "b"]) {
          const row = store.get(`${eventPath}/rsvps/${member}`);
          assert.equal(row?.status === "going", attendees.has(member), context);
        }
      }
    }
  }
});

test("concurrent last-seat callers admit one and same-user replay applies one delta", async () => {
  const store = fixture({ capacity: 1 });
  const results = await Promise.allSettled([call(store, "going", "a"), call(store, "going", "b")]);
  assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
  const failure = results.find(r => r.status === "rejected") as PromiseRejectedResult;
  assert.equal(failure.reason.code, "resource-exhausted");
  assert.equal(store.get(eventPath)?.attendeeCount, 1);
  const replay = fixture(); await Promise.all(Array.from({ length: 8 }, () => call(replay)));
  assert.equal(replay.get(eventPath)?.attendeeCount, 1);
});

test("authentication, Google verification and tenant checks fail before tenant reads", async () => {
  const store = fixture();
  await rejected(setRsvp(store, null, request, now), "unauthenticated");
  await rejected(setRsvp(store, { ...identity(), emailVerified: false }, request, now), "permission-denied", "EMAIL_NOT_VERIFIED");
  await rejected(setRsvp(store, { ...identity(), signInProvider: "password" }, request, now), "permission-denied", "PROVIDER_NOT_ALLOWED");
  await rejected(call(store, "going", "missing"), "permission-denied");
  store.seed("users/a", { ...store.get("users/a"), companyId: "beta", role: "admin" });
  await rejected(call(store), "permission-denied");
  assert.ok(store.reads.every(p => p.startsWith("users/")));
  assert.equal(store.writes, 0);
});

test("requests reject unknown identity/counter fields, invalid versions, paths and states", () => {
  for (const data of [null, [], "bad", {}, { ...request, contractVersion: 2 }, { ...request, companyId: "../beta" },
    { ...request, eventId: "a/b" }, { ...request, eventId: "." }, { ...request, eventId: "__reserved__" },
    { ...request, eventId: "x".repeat(129) }, { ...request, eventId: "event.with.dots" }, { ...request, companyId: "é" }, { ...request, status: "checkedIn" },
    ...["userId", "role", "attendeeCount", "userName", "checkedIn"].map(key => ({ ...request, [key]: "spoof" }))]) {
    assert.throws(() => parseRequest(data), ParticipationError);
  }
  assert.deepEqual(parseRequest(request), request);
});

test("full, cancelled, past and exactly-started events reject new transitions; retries stay no-op", async () => {
  await rejected(call(fixture({ capacity: 1, attendeeCount: 1 })), "resource-exhausted", "EVENT_FULL");
  await rejected(call(fixture({ status: "cancelled" })), "failed-precondition", "EVENT_CLOSED");
  for (const startTime of [now(), new Date(now().getTime() - 1)]) {
    const store = fixture({ startTime });
    await rejected(call(store), "failed-precondition");
    await rejected(call(store, "cancelled"), "failed-precondition");
    assert.equal(store.writes, 0);
  }
  const store = fixture(); await call(store);
  store.seed(eventPath, { ...store.get(eventPath), status: "cancelled", startTime: now() });
  const writes = store.writes; await call(store); assert.equal(store.writes, writes);
  await rejected(call(store, "cancelled"), "failed-precondition");
});

test("before-start cancellation is allowed when organizer has cancelled event; attendance is preserved", async () => {
  const store = fixture(); await call(store);
  store.seed(eventPath, { ...store.get(eventPath), status: "cancelled" });
  store.seed(rsvpPath, { ...store.get(rsvpPath), checkedIn: true, checkedInAt: now() });
  await call(store, "cancelled");
  assert.equal(store.get(eventPath)?.attendeeCount, 0);
  assert.equal(store.get(rsvpPath)?.checkedIn, true);
  assert.deepEqual(store.get(rsvpPath)?.checkedInAt, now());
});

test("missing events and malformed stored data fail closed without writes or underflow", async () => {
  const absent = fixture(); absent.docs.delete(eventPath); await rejected(call(absent), "not-found");
  for (const patch of [{ companyId: "beta" }, { startTime: "2030-01-02" }, { capacity: 0 }, { attendeeCount: -1 }, { attendeeCount: 0.5 }, { attendeeCount: 3 }, { status: "unexpected" }]) {
    const store = fixture(patch); await rejected(call(store), "internal"); assert.equal(store.writes, 0);
  }
  const store = fixture(); await call(store); store.seed(eventPath, { ...store.get(eventPath), attendeeCount: 0 });
  await rejected(call(store, "cancelled"), "internal"); assert.equal(store.get(eventPath)?.attendeeCount, 0);
  const bad = fixture(); await call(bad); bad.seed(rsvpPath, { ...bad.get(rsvpPath), userId: "b" });
  await rejected(call(bad, "cancelled"), "internal");
});

test("transport maps known errors and redacts unexpected failures", async () => {
  await assert.rejects(handleSetRsvp(fixture(), { data: request }), (e: any) => e.code === "unauthenticated" && e.details.reason === "UNAUTHENTICATED");
  const broken: ParticipationStore = { async runTransaction() { throw new Error("private backend detail"); } };
  const auth = { uid: "a", token: { email_verified: true, firebase: { sign_in_provider: "google.com" } } } as any;
  await assert.rejects(handleSetRsvp(broken, { auth, data: request }), (e: any) => e.code === "internal" && !JSON.stringify(e).includes("private backend detail"));
});

test("first join snapshots the member job title and department", async () => {
  const store = fixture();
  store.seed("users/a", { ...store.get("users/a"), jobTitle: "Software Engineer (Part-Time)" });
  await call(store);
  assert.equal(store.get(rsvpPath)?.userJobTitle, "Software Engineer (Part-Time)");
  assert.equal(store.get(rsvpPath)?.userDepartment, "Engineering");
});

test("a deactivated member cannot RSVP or rejoin; nothing beyond the member is read or written", async () => {
  const store = fixture();
  assert.equal((await call(store)).attendeeCount, 1);
  store.seed("users/a", { ...store.get("users/a"), status: "deactivated" });
  store.reads.length = 0; const writes = store.writes;
  await rejected(call(store, "going"), "permission-denied", "ACCOUNT_DEACTIVATED");
  await rejected(call(store, "cancelled"), "permission-denied", "ACCOUNT_DEACTIVATED");
  assert.deepEqual([...new Set(store.reads)], ["users/a"]);
  assert.equal(store.writes, writes);
  store.seed("users/a", { ...store.get("users/a"), status: "active" });
  assert.equal((await call(store, "cancelled")).attendeeCount, 0);
});
test("a member without a status field is treated as active", async () => {
  assert.equal((await call(fixture())).status, "going");
});

test("organizers RSVP like members; other-company organizers and unknown roles are refused", async () => {
  const store = fixture();
  store.seed("users/a", { ...store.get("users/a"), role: "organizer" });
  assert.equal((await call(store)).attendeeCount, 1);
  const foreign = fixture();
  foreign.seed("users/a", { ...foreign.get("users/a"), companyId: "beta", role: "organizer" });
  await rejected(call(foreign), "permission-denied", "MEMBERSHIP_CONFLICT");
  assert.ok(foreign.reads.every(p => p.startsWith("users/")));
  for (const role of ["owner", "", undefined]) {
    const unknown = fixture();
    unknown.seed("users/a", { ...unknown.get("users/a"), role });
    await rejected(call(unknown), "permission-denied", "MEMBERSHIP_CONFLICT");
    assert.equal(unknown.writes, 0);
  }
});

// Team-only events: audience = the event's teamIds (written by createEventV1/updateEventV1); see eventAudience.ts.
function teamFixture() {
  const store = fixture({ teamIds: ["team_a"], teamNames: ["A"], audience: ["team_a"] });
  store.seed("users/a", { ...store.get("users/a"), teamIds: ["team_b"] });
  store.seed("users/b", { ...store.get("users/b"), teamIds: ["team_c", "team_a"] });
  return store;
}

test("team-only events: only members of the event's teams may join; nothing is written on refusal", async () => {
  const store = teamFixture();
  const writes = store.writes;
  await assert.rejects(call(store), (error: unknown) => {
    assert.ok(error instanceof ParticipationError);
    assert.equal(error.code, "permission-denied"); assert.equal(error.reason, "EVENT_NOT_FOR_TEAM");
    assert.equal(error.message, "This event is only for some teams.");
    return true;
  });
  assert.equal(store.writes, writes); assert.equal(store.get(rsvpPath), undefined);
  // A member without any team is outside too.
  store.seed("users/a", { ...store.get("users/a"), teamIds: undefined });
  await rejected(call(store), "permission-denied", "EVENT_NOT_FOR_TEAM");
  // A "cancelled" without an RSVP row would create one: refused as well.
  await rejected(call(store, "cancelled"), "permission-denied", "EVENT_NOT_FOR_TEAM");
  assert.equal(store.get(rsvpPath), undefined);
  // A member of one of the teams joins as usual.
  assert.equal((await call(store, "going", "b")).attendeeCount, 1);
});

test("team-only events: organizers and admins are exempt; whole-company and legacy events stay open", async () => {
  for (const role of ["organizer", "admin"]) {
    const store = teamFixture();
    store.seed("users/a", { ...store.get("users/a"), role });
    assert.equal((await call(store)).attendeeCount, 1);
  }
  for (const audience of [["all"], undefined]) {
    const store = fixture(audience ? { audience } : {});
    assert.equal((await call(store)).attendeeCount, 1);
  }
  // A malformed stored audience never widens who may join.
  await rejected(call(fixture({ audience: "all" })), "permission-denied", "EVENT_NOT_FOR_TEAM");
});

test("team-only events: someone already going can still leave (and retry) after the event's teams change", async () => {
  const store = fixture();
  assert.equal((await call(store)).attendeeCount, 1);
  store.seed(eventPath, { ...store.get(eventPath), teamIds: ["team_a"], audience: ["team_a"] });
  // An acknowledgement retry of the current state is not a new join.
  assert.equal((await call(store)).attendeeCount, 1);
  assert.equal((await call(store, "cancelled")).attendeeCount, 0);
  assert.equal((await call(store, "cancelled")).attendeeCount, 0);
  // Rejoining is a new join, and the event is no longer for them.
  await rejected(call(store), "permission-denied", "EVENT_NOT_FOR_TEAM");
  assert.equal(store.get(rsvpPath)?.status, "cancelled");
});

test("setRsvpV1 sends EVENT_NOT_FOR_TEAM as permission-denied with its message key", async () => {
  await assert.rejects(handleSetRsvp(teamFixture(), { data: request, auth: { uid: "a", token: { email_verified: true, firebase: { sign_in_provider: "google.com" } } } as never }),
    (e: any) => e.code === "permission-denied" && e.details.reason === "EVENT_NOT_FOR_TEAM" && e.details.messageKey === "errors.eventNotForTeam");
});
