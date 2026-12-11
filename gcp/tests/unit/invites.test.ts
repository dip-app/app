import { strict as assert } from "node:assert";
import { test } from "node:test";
import { listCoworkers } from "../../functions/src/modules/invites/application/listCoworkers";
import type { DirectoryMember, Document, InviteAcceptedPush, InviteAnswerNotifier, InviteNotifier, InvitePushInput, InviteStore, InviteTransaction } from "../../functions/src/modules/invites/application/ports";
import { respondToInvite } from "../../functions/src/modules/invites/application/respondToInvite";
import { sendInvite } from "../../functions/src/modules/invites/application/sendInvite";
import { InviteError } from "../../functions/src/modules/invites/domain/errors";
import { nameMatches, nextBudget, parseRespond, parseSearch, parseSend, SEND_LIMIT, SEND_WINDOW_MS } from "../../functions/src/modules/invites/domain/invitePolicy";
import { toHttpsError } from "../../functions/src/modules/invites/transport/inviteFunctions";
import { eventDates } from "../../functions/src/modules/invites/infrastructure/firestoreInviteStore";
import { createRequire } from "node:module";

const { Timestamp } = createRequire(require.resolve("../../functions/package.json"))("firebase-admin/firestore") as typeof import("firebase-admin/firestore");
import { ParticipationError } from "../../functions/src/modules/participation/domain/errors";

const NOW = new Date("2030-01-01T12:00:00Z");
const now = () => NOW;
const caller = (uid = "sender") => ({ uid, emailVerified: true, signInProvider: "google.com" });
const send = { contractVersion: 1, companyId: "alpha", eventId: "event", toUserId: "friend", message: "  Join us!  ", requestId: "request-0001" };
const respond = (response: string, inviteId = "event_friend") => ({ contractVersion: 1, companyId: "alpha", inviteId, response });

/** Serialized in-memory store; transactions are all-or-nothing (writes apply only when the work resolves). */
class Store implements InviteStore {
  docs = new Map<string, Document>();
  writes: string[] = [];
  seed(path: string, data: Document) { this.docs.set(path, structuredClone(data)); }
  get(path: string) { return this.docs.get(path); }
  private event = (c: string, e: string) => `companies/${c}/events/${e}`;
  async runTransaction<T>(work: (tx: InviteTransaction) => Promise<T>): Promise<T> {
    const pending: Array<() => void> = [];
    const read = (path: string) => { const d = this.docs.get(path); return d ? structuredClone(d) : null; };
    const put = (path: string, data: Document, merge = false) => pending.push(() => {
      this.docs.set(path, merge ? { ...(this.docs.get(path) ?? {}), ...data } : data); this.writes.push(path);
    });
    const tx: InviteTransaction = {
      getMember: async (u) => read(`users/${u}`),
      getEvent: async (c, e) => read(this.event(c, e)),
      getRsvp: async (c, e, u) => read(`${this.event(c, e)}/rsvps/${u}`),
      createRsvp: (c, e, u, data) => put(`${this.event(c, e)}/rsvps/${u}`, { ...data, createdAt: "SERVER" }),
      updateRsvp: (c, e, u, data) => put(`${this.event(c, e)}/rsvps/${u}`, data, true),
      setCount: (c, e, count) => put(this.event(c, e), { attendeeCount: count }, true),
      getInvite: async (c, id) => read(`companies/${c}/invites/${id}`),
      createInvite: (c, id, data) => put(`companies/${c}/invites/${id}`, { ...data, createdAt: "SERVER" }),
      markResponded: (c, id, status) => put(`companies/${c}/invites/${id}`, { status, respondedAt: "SERVER" }, true),
      createNotification: (u, id, data) => put(`users/${u}/notifications/${id}`, { ...data, createdAt: "SERVER" }),
      getBudget: async (key) => read(`inviteRateLimits/${key}`),
      setBudget: (key, state) => put(`inviteRateLimits/${key}`, { ...state }),
    };
    const result = await work(tx);
    pending.forEach((apply) => apply());
    return result;
  }
  async getMember(uid: string) { return this.docs.get(`users/${uid}`) ?? null; }
  async getEvent(c: string, e: string) { return this.docs.get(this.event(c, e)) ?? null; }
  async listMembers(companyId: string, cap: number) {
    const all: DirectoryMember[] = [];
    for (const [path, data] of this.docs) {
      if (/^users\/[^/]+$/.test(path) && data.companyId === companyId) {
        all.push({ userId: path.slice(6), displayName: data.displayName as string, avatarId: data.avatarId as string, department: data.department as string,
          member: { companyId: data.companyId as string, role: data.role, status: data.status, teamIds: data.teamIds } });
      }
    }
    return { members: all.slice(0, cap), complete: all.length <= cap };
  }
  async memberStates(c: string, e: string, uids: readonly string[]) {
    const out = new Map<string, "going" | "invited">();
    for (const uid of uids) {
      if (this.docs.has(`companies/${c}/invites/${e}_${uid}`)) out.set(uid, "invited");
      if (this.docs.get(`${this.event(c, e)}/rsvps/${uid}`)?.status === "going") out.set(uid, "going");
    }
    return out;
  }
  budgets = 0;
  async consumeBudget(key: string, limit: number) { return ++this.budgets <= limit; }
}

function world(overrides: { attendeeCount?: number; capacity?: number; status?: string; start?: Date } = {}) {
  const store = new Store();
  const member = (company: string, name: string, extra: Document = {}) =>
    ({ companyId: company, role: "member", displayName: name, avatarId: `a-${name}`, department: "Ops", jobTitle: "", email: `${name}@x.com`, pointsBalance: 9, ...extra });
  store.seed("users/sender", member("alpha", "Sam Sender"));
  store.seed("users/friend", member("alpha", "Fran Friend"));
  store.seed("users/outsider", member("beta", "Olive Outsider"));
  store.seed("companies/alpha/events/event", {
    companyId: "alpha", title: "Pasta Night", status: overrides.status ?? "scheduled", startTime: overrides.start ?? new Date("2030-01-02T18:00:00Z"), endTime: new Date("2030-01-02T20:00:00Z"),
    capacity: overrides.capacity ?? 10, attendeeCount: overrides.attendeeCount ?? 3,
  });
  return store;
}
const notifier = () => { const calls: InvitePushInput[] = []; return { calls, invited: async (i: InvitePushInput) => { calls.push(i); } } satisfies InviteNotifier & { calls: InvitePushInput[] }; };
async function reason(promise: Promise<unknown>): Promise<string> {
  try { await promise; } catch (error) { assert.ok(error instanceof InviteError || error instanceof ParticipationError, String(error)); return error.reason; }
  throw new Error("expected failure");
}

test("sendInvite creates the invite, an in-app notification and one push", async () => {
  const store = world(); const push = notifier();
  const result = await sendInvite(store, push, caller(), send, now);
  assert.deepEqual(result, { contractVersion: 1, inviteId: "event_friend", status: "pending", created: true });
  const invite = store.get("companies/alpha/invites/event_friend")!;
  assert.equal(invite.message, "Join us!");
  assert.equal(invite.status, "pending");
  assert.equal(invite.fromUserName, "Sam Sender");
  assert.equal(invite.toUserName, "Fran Friend");
  assert.equal(invite.eventTitle, "Pasta Night");
  const notice = store.get("users/friend/notifications/invite_event_friend")!;
  assert.equal(notice.isRead, false); assert.equal(notice.targetId, "event_friend"); assert.equal(notice.type, "invite");
  assert.equal(push.calls.length, 1); assert.equal(push.calls[0]!.toUserId, "friend");
});

test("a replay with the same requestId returns the same invite without a second write or push", async () => {
  const store = world(); const push = notifier();
  await sendInvite(store, push, caller(), send, now);
  const writes = store.writes.length;
  const again = await sendInvite(store, push, caller(), send, now);
  assert.deepEqual(again, { contractVersion: 1, inviteId: "event_friend", status: "pending", created: false });
  assert.equal(store.writes.length, writes); assert.equal(push.calls.length, 1);
});

test("a different request, or a different inviter, for an invited person is ALREADY_INVITED", async () => {
  const store = world();
  store.seed("users/other", { companyId: "alpha", role: "member", displayName: "Oli", avatarId: "a", department: "" });
  await sendInvite(store, null, caller(), send, now);
  assert.equal(await reason(sendInvite(store, null, caller(), { ...send, requestId: "request-0002" }, now)), "ALREADY_INVITED");
  assert.equal(await reason(sendInvite(store, null, caller("other"), send, now)), "ALREADY_INVITED");
});

test("sendInvite refuses everyone who should not be invited", async () => {
  const going = world();
  going.seed("companies/alpha/events/event/rsvps/friend", { status: "going", companyId: "alpha", eventId: "event", userId: "friend", checkedIn: false });
  assert.equal(await reason(sendInvite(going, null, caller(), send, now)), "ALREADY_GOING");
  const left = world();
  left.seed("companies/alpha/events/event/rsvps/friend", { status: "cancelled" });
  assert.equal((await sendInvite(left, null, caller(), send, now)).created, true);
  assert.equal(await reason(sendInvite(world(), null, caller(), { ...send, toUserId: "sender" }, now)), "CANNOT_INVITE_SELF");
  assert.equal(await reason(sendInvite(world(), null, caller(), { ...send, toUserId: "outsider" }, now)), "RECIPIENT_NOT_FOUND");
  assert.equal(await reason(sendInvite(world(), null, caller(), { ...send, toUserId: "nobody" }, now)), "RECIPIENT_NOT_FOUND");
  assert.equal(await reason(sendInvite(world(), null, caller("outsider"), send, now)), "MEMBERSHIP_CONFLICT");
  assert.equal(await reason(sendInvite(world(), null, caller(), { ...send, eventId: "missing" }, now)), "EVENT_NOT_FOUND");
});

test("cancelled, started and full events cannot be invited to", async () => {
  assert.equal(await reason(sendInvite(world({ status: "cancelled" }), null, caller(), send, now)), "EVENT_CANCELLED");
  assert.equal(await reason(sendInvite(world({ start: new Date("2029-12-31T10:00:00Z") }), null, caller(), send, now)), "EVENT_CLOSED");
  assert.equal(await reason(sendInvite(world({ attendeeCount: 10 }), null, caller(), send, now)), "EVENT_FULL");
});

test("a failed push never fails or undoes the committed invite", async () => {
  const store = world();
  const result = await sendInvite(store, { invited: async () => { throw new Error("fcm down"); } }, caller(), send, now);
  assert.equal(result.created, true); assert.ok(store.get("companies/alpha/invites/event_friend"));
});

test("sendInvite is rate limited per sender per hour and never writes on refusal", async () => {
  const store = world();
  for (let i = 0; i < SEND_LIMIT; i++) {
    store.seed(`users/f${i}`, { companyId: "alpha", role: "member", displayName: `F${i}`, avatarId: "a", department: "" });
    await sendInvite(store, null, caller(), { ...send, toUserId: `f${i}`, requestId: `request-${1000 + i}` }, now);
  }
  store.seed("users/extra", { companyId: "alpha", role: "member", displayName: "Extra", avatarId: "a", department: "" });
  assert.equal(await reason(sendInvite(store, null, caller(), { ...send, toUserId: "extra", requestId: "request-9999" }, now)), "RATE_LIMITED");
  assert.equal(store.get("companies/alpha/invites/event_extra"), undefined);
  const later = () => new Date(NOW.getTime() + SEND_WINDOW_MS);
  assert.equal((await sendInvite(store, null, caller(), { ...send, toUserId: "extra", requestId: "request-9999" }, later)).created, true);
});

test("authentication is required for every command", async () => {
  assert.equal(await reason(sendInvite(world(), null, null, send, now)), "UNAUTHENTICATED");
  assert.equal(await reason(respondToInvite(world(), { ...caller(), emailVerified: false }, respond("accepted"), now)), "EMAIL_NOT_VERIFIED");
  assert.equal(await reason(listCoworkers(world(), { ...caller(), signInProvider: "password" }, { contractVersion: 1, companyId: "alpha", eventId: "event", query: "fr" }, now)), "PROVIDER_NOT_ALLOWED");
});

test("accepting joins through the RSVP path: RSVP row, attendee count and accepted invite", async () => {
  const store = world();
  await sendInvite(store, null, caller(), send, now);
  const result = await respondToInvite(store, caller("friend"), respond("accepted"), now);
  assert.deepEqual(result, { contractVersion: 1, inviteId: "event_friend", status: "accepted", rsvpStatus: "going", attendeeCount: 4 });
  assert.equal(store.get("companies/alpha/events/event")!.attendeeCount, 4);
  const rsvp = store.get("companies/alpha/events/event/rsvps/friend")!;
  assert.equal(rsvp.status, "going"); assert.equal(rsvp.userName, "Fran Friend");
  assert.equal(store.get("companies/alpha/invites/event_friend")!.status, "accepted");
});

test("accepting a full event is refused whole: no RSVP, no count change, the invite stays pending", async () => {
  const store = world();
  await sendInvite(store, null, caller(), send, now);
  const event = store.get("companies/alpha/events/event")!; event.attendeeCount = 10;
  assert.equal(await reason(respondToInvite(store, caller("friend"), respond("accepted"), now)), "EVENT_FULL");
  assert.equal(store.get("companies/alpha/invites/event_friend")!.status, "pending");
  assert.equal(store.get("companies/alpha/events/event/rsvps/friend"), undefined);
  assert.equal(store.get("companies/alpha/events/event")!.attendeeCount, 10);
});

test("accepting after the event started or was cancelled fails with EVENT_CLOSED and stays pending", async () => {
  for (const patch of [{ status: "cancelled" }, { startTime: new Date("2029-12-31T10:00:00Z") }]) {
    const store = world();
    await sendInvite(store, null, caller(), send, now);
    Object.assign(store.get("companies/alpha/events/event")!, patch);
    assert.equal(await reason(respondToInvite(store, caller("friend"), respond("accepted"), now)), "EVENT_CLOSED");
    assert.equal(store.get("companies/alpha/invites/event_friend")!.status, "pending");
  }
});

test("accepting is idempotent and never double counts; a previously going recipient just gets the invite marked", async () => {
  const store = world();
  await sendInvite(store, null, caller(), send, now);
  await respondToInvite(store, caller("friend"), respond("accepted"), now);
  const again = await respondToInvite(store, caller("friend"), respond("accepted"), now);
  assert.equal(again.status, "accepted"); assert.equal(again.attendeeCount, 4);
  assert.equal(store.get("companies/alpha/events/event")!.attendeeCount, 4);
  // Joined through the normal RSVP before answering: the count does not move.
  const other = world();
  await sendInvite(other, null, caller(), send, now);
  other.seed("companies/alpha/events/event/rsvps/friend", { companyId: "alpha", eventId: "event", userId: "friend", status: "going", checkedIn: false });
  other.get("companies/alpha/events/event")!.attendeeCount = 4;
  const result = await respondToInvite(other, caller("friend"), respond("accepted"), now);
  assert.equal(result.attendeeCount, 4); assert.equal(other.get("companies/alpha/invites/event_friend")!.status, "accepted");
});

test("declining records the answer without any RSVP; the opposite answer afterwards is refused; replay is safe", async () => {
  const store = world();
  await sendInvite(store, null, caller(), send, now);
  const result = await respondToInvite(store, caller("friend"), respond("declined"), now);
  assert.deepEqual(result, { contractVersion: 1, inviteId: "event_friend", status: "declined" });
  assert.equal(store.get("companies/alpha/events/event/rsvps/friend"), undefined);
  assert.equal((await respondToInvite(store, caller("friend"), respond("declined"), now)).status, "declined");
  assert.equal(await reason(respondToInvite(store, caller("friend"), respond("accepted"), now)), "INVITE_ALREADY_RESPONDED");
  // A declined invitation also blocks a re-invite (one invitation per person per event).
  assert.equal(await reason(sendInvite(store, null, caller(), { ...send, requestId: "request-0003" }, now)), "ALREADY_INVITED");
});

test("only the recipient can respond; the sender, a stranger and other tenants get INVITE_NOT_FOUND", async () => {
  const store = world();
  await sendInvite(store, null, caller(), send, now);
  assert.equal(await reason(respondToInvite(store, caller("sender"), respond("accepted"), now)), "INVITE_NOT_FOUND");
  assert.equal(await reason(respondToInvite(store, caller("outsider"), respond("accepted"), now)), "MEMBERSHIP_CONFLICT");
  assert.equal(await reason(respondToInvite(store, caller("friend"), respond("accepted", "event_nobody"), now)), "INVITE_NOT_FOUND");
  assert.equal(store.get("companies/alpha/invites/event_friend")!.status, "pending");
});

test("the directory returns only name, avatar, team and state, never other profile fields", async () => {
  const store = world();
  store.seed("users/fred", { companyId: "alpha", role: "member", displayName: "Frédéric Moreau", avatarId: "a-f", department: "Design", email: "secret@x.com", pointsBalance: 5 });
  store.seed("companies/alpha/events/event/rsvps/fred", { status: "going" });
  const result = await listCoworkers(store, caller(), { contractVersion: 1, companyId: "alpha", eventId: "event", query: "fr" }, now);
  assert.deepEqual(result.coworkers.map((c) => [c.userId, c.state]), [["friend", "available"], ["fred", "going"]]);
  for (const coworker of result.coworkers) assert.deepEqual(Object.keys(coworker).sort(), ["avatarId", "department", "displayName", "state", "userId"]);
  assert.equal(JSON.stringify(result).includes("secret@x.com"), false);
  assert.equal(result.truncated, false);
  await sendInvite(store, null, caller(), send, now);
  const next = await listCoworkers(store, caller(), { contractVersion: 1, companyId: "alpha", eventId: "event", query: "fran" }, now);
  assert.equal(next.coworkers[0]!.state, "invited");
});

test("the directory excludes the caller and other companies and enforces the query rules and rate budget", async () => {
  const store = world();
  const names = (await listCoworkers(store, caller(), { contractVersion: 1, companyId: "alpha", eventId: "event", query: "sa" }, now)).coworkers;
  assert.deepEqual(names, []);
  assert.deepEqual((await listCoworkers(store, caller(), { contractVersion: 1, companyId: "alpha", eventId: "event", query: "ol" }, now)).coworkers, []);
  assert.equal(await reason(listCoworkers(store, caller("outsider"), { contractVersion: 1, companyId: "alpha", eventId: "event", query: "fr" }, now)), "MEMBERSHIP_CONFLICT");
  assert.throws(() => parseSearch({ contractVersion: 1, companyId: "alpha", eventId: "event", query: "f" }), (e: InviteError) => e.fields.includes("query"));
  const limited = world(); limited.budgets = 1000;
  assert.equal(await reason(listCoworkers(limited, caller(), { contractVersion: 1, companyId: "alpha", eventId: "event", query: "fr" }, now)), "RATE_LIMITED");
});

test("requests are validated strictly", () => {
  assert.equal(parseSend(send).message, "Join us!");
  assert.equal(parseSend({ ...send, message: undefined }).message, "");
  for (const patch of [{ contractVersion: 2 }, { toUserId: "a/b" }, { requestId: "short" }, { message: "x".repeat(201) }, { message: 5 }, { fromUserId: "x" }, { message: "bad\u0007" }]) {
    assert.throws(() => parseSend({ ...send, ...patch }), (e: InviteError) => e.reason === "VALIDATION_FAILED", JSON.stringify(patch));
  }
  assert.equal(parseRespond(respond("accepted")).response, "accepted");
  for (const patch of [{ response: "maybe" }, { inviteId: "a/b" }, { rsvpStatus: "going" }]) {
    assert.throws(() => parseRespond({ ...respond("accepted"), ...patch }), (e: InviteError) => e.reason === "VALIDATION_FAILED");
  }
  assert.throws(() => parseSend(null));
});

test("pure helpers: name matching and the fixed-window budget", () => {
  assert.equal(nameMatches("Frédéric Moreau", "fre"), true);
  assert.equal(nameMatches("Frédéric Moreau", "mor fre"), true);
  assert.equal(nameMatches("Anne-Marie Cole", "marie"), true);
  assert.equal(nameMatches("Frédéric Moreau", "zz"), false);
  assert.deepEqual(nextBudget(null, 5000, 3, 1000), { windowStart: 5000, count: 1 });
  assert.deepEqual(nextBudget({ windowStart: 5000, count: 2 }, 5500, 3, 1000), { windowStart: 5000, count: 3 });
  assert.equal(nextBudget({ windowStart: 5000, count: 3 }, 5500, 3, 1000), null);
  assert.deepEqual(nextBudget({ windowStart: 5000, count: 3 }, 6100, 3, 1000), { windowStart: 6000, count: 1 });
  assert.equal(nextBudget({ windowStart: 9000, count: 0 }, 5500, 3, 1000), null);
  assert.equal(nextBudget({ windowStart: "x", count: 0 }, 5500, 3, 1000), null);
});

test("errors map to callable errors with a stable reason and no internals", () => {
  const mapped = toHttpsError(new InviteError("failed-precondition", "ALREADY_INVITED", "x"));
  assert.equal(mapped.code, "failed-precondition"); assert.deepEqual(mapped.details, { reason: "ALREADY_INVITED" });
  assert.equal(toHttpsError(new ParticipationError("resource-exhausted", "EVENT_FULL", "full")).code, "resource-exhausted");
  const internal = toHttpsError(new Error("secret detail"));
  assert.equal(internal.code, "internal"); assert.equal(internal.message.includes("secret"), false);
  assert.equal(toHttpsError(new InviteError("internal", "INVALID_STORED_DATA", "bad")).code, "internal");
});

test("deactivated accounts are refused everywhere and organizers take part", async () => {
  const store = world();
  store.seed("users/gone", { companyId: "alpha", role: "member", status: "deactivated", displayName: "Gus Gone", avatarId: "a", department: "" });
  store.seed("users/boss", { companyId: "alpha", role: "organizer", displayName: "Olga Boss", avatarId: "a", department: "" });
  assert.equal(await reason(sendInvite(store, null, caller(), { ...send, toUserId: "gone", requestId: "request-0009" }, now)), "RECIPIENT_NOT_FOUND");
  assert.equal(await reason(sendInvite(store, null, caller("gone"), send, now)), "MEMBERSHIP_CONFLICT");
  assert.equal((await sendInvite(store, null, caller(), { ...send, toUserId: "boss", requestId: "request-0010" }, now)).created, true);
  assert.equal((await sendInvite(store, null, caller("boss"), { ...send, toUserId: "friend", requestId: "request-0011" }, now)).created, true);
  const found = await listCoworkers(store, caller(), { contractVersion: 1, companyId: "alpha", eventId: "event", query: "g" + "u" }, now);
  assert.deepEqual(found.coworkers, [], "a deactivated member is not in the directory");
  const boss = await listCoworkers(store, caller(), { contractVersion: 1, companyId: "alpha", eventId: "event", query: "ol" }, now);
  assert.deepEqual(boss.coworkers.map((c) => c.userId), ["boss"]);
  // A member deactivated after being invited can no longer answer (nor rejoin the event through the invite).
  await sendInvite(store, null, caller(), { ...send, toUserId: "friend", requestId: "request-0012" }, now).catch(() => undefined);
  store.get("users/friend")!.status = "deactivated";
  assert.equal(await reason(respondToInvite(store, caller("friend"), respond("accepted"), now)), "MEMBERSHIP_CONFLICT");
});

function answerNotifier(fail = false) {
  const calls: InviteAcceptedPush[] = [];
  const notifier: InviteAnswerNotifier = { accepted: async (input) => { if (fail) throw new Error("down"); calls.push(input); } };
  return { calls, notifier };
}

test("accepting notifies only the original sender, once; declines and replays are silent", async () => {
  const store = world(); const { calls, notifier } = answerNotifier();
  await sendInvite(store, null, caller(), send, now);
  await respondToInvite(store, caller("friend"), respond("accepted"), now, notifier);
  await respondToInvite(store, caller("friend"), respond("accepted"), now, notifier);
  assert.deepEqual(calls, [{ companyId: "alpha", eventId: "event", eventTitle: "Pasta Night", inviteId: "event_friend", senderId: "sender", responderName: "Fran Friend", eventStartTime: new Date("2030-01-02T18:00:00Z"), eventEndTime: new Date("2030-01-02T20:00:00Z") }]);

  const declined = world(); const quiet = answerNotifier();
  await sendInvite(declined, null, caller(), send, now);
  await respondToInvite(declined, caller("friend"), respond("declined"), now, quiet.notifier);
  assert.equal(quiet.calls.length, 0);
});

test("a refused acceptance (event full) and a non-recipient push nothing", async () => {
  const store = world(); const { calls, notifier } = answerNotifier();
  await sendInvite(store, null, caller(), send, now);
  store.get("companies/alpha/events/event")!.attendeeCount = 10;
  await assert.rejects(respondToInvite(store, caller("friend"), respond("accepted"), now, notifier));
  await assert.rejects(respondToInvite(store, caller("sender"), respond("accepted"), now, notifier));
  assert.equal(calls.length, 0);
});

test("a failing answer notifier never fails the acceptance", async () => {
  const store = world(); const { notifier } = answerNotifier(true);
  await sendInvite(store, null, caller(), send, now);
  const result = await respondToInvite(store, caller("friend"), respond("accepted"), now, notifier);
  assert.equal(result.status, "accepted");
  assert.equal(store.get("companies/alpha/invites/event_friend")!.status, "accepted");
});

test("the invite push carries start, end and venue for the email", async () => {
  const store = world();
  store.seed("companies/alpha/events/event", { ...store.get("companies/alpha/events/event")!, venue: { name: "Trattoria", address: "5 Pasta Ln", locality: "Pittsburgh, PA" } });
  const push = notifier();
  await sendInvite(store, push, caller(), send, now);
  const input = push.calls[0]!;
  assert.deepEqual([input.eventStartTime, input.eventEndTime], [new Date("2030-01-02T18:00:00Z"), new Date("2030-01-02T20:00:00Z")]);
  assert.deepEqual([input.venueName, input.venueAddress], ["Trattoria", "5 Pasta Ln, Pittsburgh, PA"]);
});

test("the Firestore adapter hands the application both event times as Dates (a Timestamp end time dropped every invite email)", () => {
  const start = new Date("2030-01-02T18:00:00Z");
  const end = new Date("2030-01-02T20:00:00Z");
  const out = eventDates({ title: "Pasta Night", startTime: Timestamp.fromDate(start), endTime: Timestamp.fromDate(end) });
  assert.ok(out.startTime instanceof Date && out.endTime instanceof Date);
  assert.deepEqual([out.startTime, out.endTime], [start, end]);
  assert.equal(out.title, "Pasta Night");
});

// Team-only events (audience = the event's teamIds). Field names and values as written by createEventV1/updateEventV1.
function teamWorld() {
  const store = world();
  Object.assign(store.get("companies/alpha/events/event")!, { teamIds: ["team_a"], teamNames: ["A"], audience: ["team_a"] });
  Object.assign(store.get("users/sender")!, { teamIds: ["team_a"] });
  Object.assign(store.get("users/friend")!, { teamIds: ["team_a", "team_c"] });
  const member = (name: string, extra: Document) =>
    ({ companyId: "alpha", role: "member", displayName: name, avatarId: `a-${name}`, department: "Ops", jobTitle: "", ...extra });
  store.seed("users/bea", member("Fay Bea", { teamIds: ["team_b"] }));
  store.seed("users/nobody", member("Fay Noteam", {}));
  store.seed("users/org", member("Fay Organizer", { role: "organizer" }));
  return store;
}

test("team-only events: sendInvite needs a sender who can see the event and a recipient on one of its teams", async () => {
  // Both on the team: allowed.
  assert.equal((await sendInvite(teamWorld(), null, caller(), send, now)).created, true);
  // Recipient outside the teams (another team, or no team): refused with nothing written.
  for (const toUserId of ["bea", "nobody"]) {
    const store = teamWorld();
    const error = await sendInvite(store, null, caller(), { ...send, toUserId }, now).catch((e: unknown) => e);
    assert.ok(error instanceof InviteError); assert.equal(error.reason, "EVENT_NOT_FOR_TEAM"); assert.equal(error.code, "permission-denied");
    assert.equal(error.message, "This event is only for some teams.");
    assert.deepEqual(store.writes, []);
  }
  // Sender outside the teams who knows the id: refused, even towards a team member.
  for (const uid of ["bea", "nobody"]) {
    assert.equal(await reason(sendInvite(teamWorld(), null, caller(uid), send, now)), "EVENT_NOT_FOR_TEAM");
  }
  // A sender who already joined (their team was removed later) still sees the event and may invite a team member.
  const joined = teamWorld();
  joined.seed("companies/alpha/events/event/rsvps/bea", { status: "going", companyId: "alpha", eventId: "event", userId: "bea", checkedIn: false });
  assert.equal((await sendInvite(joined, null, caller("bea"), send, now)).created, true);
  const left = teamWorld();
  left.seed("companies/alpha/events/event/rsvps/bea", { status: "cancelled", companyId: "alpha", eventId: "event", userId: "bea", checkedIn: false });
  assert.equal(await reason(sendInvite(left, null, caller("bea"), send, now)), "EVENT_NOT_FOR_TEAM");
  // Organizers are exempt either way: they may invite, and be invited by a team member.
  assert.equal((await sendInvite(teamWorld(), null, caller("org"), send, now)).created, true);
  assert.equal((await sendInvite(teamWorld(), null, caller(), { ...send, toUserId: "org" }, now)).created, true);
  // A whole-company event (audience ["all"]) and a legacy event without audience stay open to everyone.
  for (const audience of [["all"], undefined]) {
    const store = teamWorld();
    const event = store.get("companies/alpha/events/event")!;
    if (audience) event.audience = audience; else { delete event.audience; delete event.teamIds; }
    assert.equal((await sendInvite(store, null, caller("nobody"), { ...send, toUserId: "bea" }, now)).created, true);
  }
});

test("team-only events: accepting an invite runs the same audience check and leaves the invite pending", async () => {
  const store = teamWorld();
  await sendInvite(store, null, caller(), send, now);
  // The recipient left the team after being invited.
  store.get("users/friend")!.teamIds = ["team_c"];
  assert.equal(await reason(respondToInvite(store, caller("friend"), respond("accepted"), now)), "EVENT_NOT_FOR_TEAM");
  assert.equal(store.get("companies/alpha/invites/event_friend")!.status, "pending");
  assert.equal(store.get("companies/alpha/events/event/rsvps/friend"), undefined);
  assert.equal(store.get("companies/alpha/events/event")!.attendeeCount, 3);
  // Declining is always possible.
  assert.equal((await respondToInvite(store, caller("friend"), respond("declined"), now)).status, "declined");
  // Back on the team: a fresh invite can be accepted.
  const again = teamWorld();
  await sendInvite(again, null, caller(), send, now);
  assert.equal((await respondToInvite(again, caller("friend"), respond("accepted"), now)).rsvpStatus, "going");
});

test("team-only events: the invite directory is for those who can see the event and lists only eligible people", async () => {
  const store = teamWorld();
  const search = (uid: string) => listCoworkers(store, caller(uid), { contractVersion: 1, companyId: "alpha", eventId: "event", query: "fa" }, now);
  // Fran (team_a) and the organizer are listed; Bea (team_b) and the member without teams are not.
  assert.deepEqual((await search("sender")).coworkers.map((c) => c.userId).sort(), ["org"]);
  assert.deepEqual((await listCoworkers(store, caller(), { contractVersion: 1, companyId: "alpha", eventId: "event", query: "fr" }, now)).coworkers.map((c) => c.userId), ["friend"]);
  assert.equal(await reason(search("bea")), "EVENT_NOT_FOR_TEAM");
  assert.equal(await reason(search("nobody")), "EVENT_NOT_FOR_TEAM");
  assert.deepEqual((await search("org")).coworkers.map((c) => c.userId).sort(), []);
  store.seed("companies/alpha/events/event/rsvps/bea", { status: "going" });
  assert.deepEqual((await search("bea")).coworkers.map((c) => c.userId), ["org"]);
});

test("EVENT_NOT_FOR_TEAM maps to permission-denied with its reason and message key", () => {
  const mapped = toHttpsError(new InviteError("permission-denied", "EVENT_NOT_FOR_TEAM", "This event is only for some teams."));
  assert.equal(mapped.code, "permission-denied");
  assert.deepEqual(mapped.details, { reason: "EVENT_NOT_FOR_TEAM", messageKey: "errors.eventNotForTeam" });
  const shared = toHttpsError(new ParticipationError("permission-denied", "EVENT_NOT_FOR_TEAM", "This event is only for some teams."));
  assert.deepEqual(shared.details, { reason: "EVENT_NOT_FOR_TEAM", messageKey: "errors.eventNotForTeam" });
});
