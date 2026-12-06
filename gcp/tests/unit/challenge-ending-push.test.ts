import { strict as assert } from "node:assert";
import { test } from "node:test";
import { challengeEndingRequest, runChallengeEndingPushes } from "../../functions/src/modules/notifications/application/challengeEnding";
import { deliverNotification, type RouterDependencies } from "../../functions/src/modules/notifications/application/router";
import type { DeviceToken } from "../../functions/src/modules/notifications/application/ports";
import type { EndingChallengeReader, MemberPager, SubmissionDirectory, WeeklyTheme } from "../../functions/src/modules/notifications/application/routerPorts";
import { NOTIFICATION_KINDS } from "../../functions/src/modules/notifications/domain/categories";
import {
  CHALLENGE_ENDING_SCHEDULE, CHALLENGE_ENDING_TIME_ZONE, calendarDay, challengeEndingId, endsTomorrow,
} from "../../functions/src/modules/notifications/domain/challengeEnding";
import { resolvePreferences } from "../../functions/src/modules/notifications/domain/preferences";
import { challengeEndingPush, type PushMessage } from "../../functions/src/modules/notifications/domain/push";
import { rateClassOf } from "../../functions/src/modules/notifications/domain/rateLimit";
import type { Locale } from "../../functions/src/modules/i18n";

// Saturday Nov 14 2026, 10:00 New York (EST, UTC-5): the scheduled run.
const NOW = new Date("2026-11-14T15:00:00Z");
// The weekly window Mon Nov 9 00:00 to Mon Nov 16 00:00 New York; its last day is Sunday Nov 15.
const START = new Date("2026-11-09T05:00:00Z");
const END = new Date("2026-11-16T05:00:00Z");

const challenge = (overrides: Partial<WeeklyTheme> = {}): WeeklyTheme => ({
  companyId: "c1", challengeId: "w46", title: "Step it up", startDate: START, endDate: END, pointsReward: 50, ...overrides,
});

// ---------------------------------------------------------------------------------------------------------------
// Window

test("schedule: daily 10:00 America/New_York", () => {
  assert.equal(CHALLENGE_ENDING_SCHEDULE, "every day 10:00");
  assert.equal(CHALLENGE_ENDING_TIME_ZONE, "America/New_York");
});

test("endsTomorrow: due only on the run the day before the challenge's last New York day", () => {
  const window = { startDate: START, endDate: END };
  assert.equal(calendarDay(NOW), "2026-11-14");
  assert.equal(endsTomorrow(window, NOW), true, "Saturday run: last day Sunday is tomorrow");
  assert.equal(endsTomorrow(window, new Date("2026-11-13T15:00:00Z")), false, "Friday run: two days left");
  assert.equal(endsTomorrow(window, new Date("2026-11-15T15:00:00Z")), false, "Sunday run: ends today");
  // An end of Sunday 23:59:59 has the same last day.
  assert.equal(endsTomorrow({ startDate: START, endDate: new Date("2026-11-16T04:59:59Z") }, NOW), true);
  // Not started yet, or already over: never due.
  assert.equal(endsTomorrow({ startDate: new Date("2026-11-14T16:00:00Z"), endDate: END }, NOW), false);
  assert.equal(endsTomorrow({ startDate: START, endDate: new Date("2026-11-14T14:00:00Z") }, NOW), false);
});

test("endsTomorrow: each end instant is due on exactly one daily run, across the DST change", () => {
  // Runs at 10:00 New York from Oct 25 to Nov 14 (DST ends Nov 1); ends every 3 hours over the same span.
  const runs: Date[] = [];
  for (let day = 25; day <= 45; day++) {
    const date = new Date(Date.UTC(2026, 9, day));
    const offsetHours = date < new Date("2026-11-01T00:00:00Z") ? 4 : 5;
    runs.push(new Date(Date.UTC(2026, 9, day, 10 + offsetHours)));
  }
  for (let t = Date.parse("2026-10-28T00:00:00Z"); t < Date.parse("2026-11-12T00:00:00Z"); t += 3 * 3_600_000) {
    const window = { startDate: new Date("2026-10-20T00:00:00Z"), endDate: new Date(t) };
    assert.equal(runs.filter((run) => endsTomorrow(window, run)).length, 1, new Date(t).toISOString());
  }
});

// ---------------------------------------------------------------------------------------------------------------
// Copy and payload

test("challengeEndingPush: English copy, deep link, category, expiry at the window end", () => {
  const push = challengeEndingPush("c1", "w46", "Step it up", 50, END);
  assert.equal(push.title, "Challenge ends tomorrow");
  assert.equal(push.body, "Finish “Step it up” to earn 50 points.");
  assert.deepEqual(push.data, { type: "challenge_ending", companyId: "c1", challengeId: "w46", deepLink: "dip://challenges/w46", category: "challenges" });
  assert.equal(push.category, "challenges");
  assert.equal(push.apnsCategory, "DIP_OPEN");
  assert.equal(push.threadId, "challenge-w46");
  assert.equal(push.collapseId, "challenge-ending-w46");
  assert.equal(push.expiresAt, END);
  assert.equal(challengeEndingPush("c1", "w46", "Step it up", 1).body, "Finish “Step it up” to earn 1 point.");
  assert.equal(challengeEndingPush("c1", "w46", "Step it up", 0).body, "Finish “Step it up” before it closes.");
  assert.equal(challengeEndingPush("c1", "w46", " ", 0).body, "Finish “Weekly challenge” before it closes.");
  assert.ok(challengeEndingPush("c1", "w46", "x".repeat(200), 10).body.length < 100);
});

test("challengeEndingPush: Spanish copy with the same payload", () => {
  const push = challengeEndingPush("c1", "w46", "Step it up", 50, END, "es");
  assert.equal(push.title, "El reto termina mañana");
  assert.equal(push.body, "Completa “Step it up” para ganar 50 puntos.");
  assert.equal(challengeEndingPush("c1", "w46", "Step it up", 1, END, "es").body, "Completa “Step it up” para ganar 1 punto.");
  assert.equal(challengeEndingPush("c1", "w46", "Step it up", 0, END, "es").body, "Completa “Step it up” antes de que cierre.");
  assert.deepEqual(push.data, challengeEndingPush("c1", "w46", "Step it up", 50, END).data);
});

test("registry: challenge_ending is a push-only challenges kind on the shared cap", () => {
  assert.deepEqual(NOTIFICATION_KINDS.challenge_ending, { category: "challenges", eventLevel: null, inAppType: null });
  assert.equal(rateClassOf("challenge_ending"), "shared");
});

test("challengeEndingRequest: one recipient, receipt id keyed by challenge and user, localized builder", () => {
  const request = challengeEndingRequest(challenge(), "u1");
  assert.equal(request.id, challengeEndingId("w46", "u1"));
  assert.match(request.id, /^challenge_ending_[0-9a-f]{40}$/);
  assert.notEqual(challengeEndingId("w46", "u2"), request.id);
  assert.notEqual(challengeEndingId("w47", "u1"), request.id);
  assert.equal(challengeEndingId("w46", "u1"), request.id, "deterministic");
  assert.equal(challengeEndingId("x".repeat(128), "y".repeat(128)).length <= 200, true);
  assert.equal(request.kind, "challenge_ending");
  assert.deepEqual(request.recipients, [{ uid: "u1" }]);
  assert.deepEqual(request.push, request.pushFor!("en"));
  assert.equal(request.pushFor!("es").title, "El reto termina mañana");
  assert.equal(request.email, undefined);
  assert.equal(request.inApp, undefined);
});

// ---------------------------------------------------------------------------------------------------------------
// Scheduler run with the real router and in-memory ports

interface World {
  challenges: WeeklyTheme[];
  members: Record<string, string[]>;
  submitted: Record<string, string[]>;
  pushOff?: string[];
  locales?: Record<string, Locale>;
  failSubmissionsFor?: string;
}

function harness(world: World) {
  const receipts = new Map<string, "processing" | "done">();
  const sent: Array<{ tokens: string[]; message: PushMessage }> = [];
  const queries: Array<{ from: Date; to: Date }> = [];
  const reader: EndingChallengeReader = {
    async endingBetween(from, to) {
      queries.push({ from, to });
      return world.challenges.filter((c) => c.endDate > from && c.endDate <= to);
    },
  };
  // Pages of two to exercise the cursor.
  const pager: MemberPager = {
    async page(companyId, afterUid) {
      const all = [...(world.members[companyId] ?? [])].sort();
      const rest = afterUid ? all.filter((uid) => uid > afterUid) : all;
      const uids = rest.slice(0, 2);
      return { uids, last: rest.length > 2 ? uids[uids.length - 1]! : null };
    },
  };
  const submissions: SubmissionDirectory = {
    async submittedAmong(_companyId, challengeId, uids) {
      if (challengeId === world.failSubmissionsFor) throw new TypeError("boom");
      return new Set(uids.filter((uid) => (world.submitted[challengeId] ?? []).includes(uid)));
    },
  };
  const router: RouterDependencies = {
    messaging: { async sendMulticast(tokens, message) { sent.push({ tokens: [...tokens], message }); return tokens.map(() => ({ success: true })); } },
    devices: {
      async tokensFor(uids) { return uids.map((uid): DeviceToken => ({ uid, tokenHash: `h-${uid}`, token: `t-${uid}` })); },
      async remove() { /* none */ },
    },
    preferences: {
      async preferencesFor(uids) {
        return new Map(uids.map((uid) => [uid, resolvePreferences((world.pushOff ?? []).includes(uid) ? { push: { challenges: false } } : undefined)]));
      },
    },
    receipts: {
      async claim(id) { if (receipts.has(id)) return false; receipts.set(id, "processing"); return true; },
      async complete(id) { receipts.set(id, "done"); },
      async isDone(id) { return receipts.get(id) === "done"; },
    },
    rateLimiter: { async admit(uids) { return new Set(uids); } },
    locales: { async localesFor(uids) { return new Map(uids.map((uid) => [uid, world.locales?.[uid] ?? "en"])); } },
    clock: { now: () => NOW },
  };
  const errors: Array<Record<string, unknown>> = [];
  const run = () => runChallengeEndingPushes({
    challenges: reader, members: pager, submissions, now: () => NOW,
    deliver: (request) => deliverNotification(router, request),
    isDone: (key) => router.receipts.isDone(key),
    logger: { info: () => undefined, warn: () => undefined, error: (_m, fields) => { errors.push(fields); } },
  });
  return { run, sent, receipts, queries, errors };
}

const pushedTo = (sent: Array<{ tokens: string[] }>) => sent.flatMap((s) => s.tokens.map((t) => t.slice(2))).sort();

test("run: only non-submitting members of the challenge's company, only for challenges ending tomorrow", async () => {
  const h = harness({
    challenges: [
      challenge(),
      challenge({ companyId: "c2", challengeId: "w2", endDate: new Date("2026-11-17T05:00:00Z") }), // ends Monday: not yet
    ],
    members: { c1: ["u1", "u2", "u3", "u4", "u5"], c2: ["x1"] },
    submitted: { w46: ["u2", "u4"] },
  });
  const stats = await h.run();
  assert.deepEqual(pushedTo(h.sent), ["u1", "u3", "u5"]);
  assert.deepEqual(stats, { challenges: 1, recipients: 3, delivered: 3, alreadySent: 0, failed: 0 });
  assert.equal(h.queries[0]!.from.getTime(), NOW.getTime());
  for (const { message } of h.sent) assert.equal(message.data.deepLink, "dip://challenges/w46");
});

test("run: a rerun is a no-op (per-user receipts)", async () => {
  const h = harness({ challenges: [challenge()], members: { c1: ["u1", "u2", "u3"] }, submitted: {} });
  await h.run();
  assert.equal(h.sent.length, 3);
  const second = await h.run();
  assert.equal(h.sent.length, 3, "nothing sent twice");
  assert.deepEqual(second, { challenges: 1, recipients: 3, delivered: 0, alreadySent: 3, failed: 0 });
  assert.ok([...h.receipts.keys()].every((key) => key.startsWith("c1/challenge_ending_")));
});

test("run: a member who submits after the first run is not pushed again, and a new non-submitter still is", async () => {
  const world: World = { challenges: [challenge()], members: { c1: ["u1", "u2"] }, submitted: {} };
  const h = harness(world);
  await h.run();
  world.submitted.w46 = ["u1"];
  world.members.c1!.push("u3");
  await h.run();
  assert.deepEqual(pushedTo(h.sent), ["u1", "u2", "u3"]);
});

test("run: the challenges push switch opts a member out", async () => {
  const h = harness({ challenges: [challenge()], members: { c1: ["u1", "u2"] }, submitted: {}, pushOff: ["u2"] });
  const stats = await h.run();
  assert.deepEqual(pushedTo(h.sent), ["u1"]);
  assert.equal(stats.delivered, 2, "both went through the router; the switch blocked u2 there");
});

test("run: per-recipient language", async () => {
  const h = harness({ challenges: [challenge()], members: { c1: ["u1", "u2"] }, submitted: {}, locales: { u2: "es" } });
  await h.run();
  const byUid = new Map(h.sent.flatMap((s) => s.tokens.map((t) => [t.slice(2), s.message] as const)));
  assert.equal(byUid.get("u1")!.title, "Challenge ends tomorrow");
  assert.equal(byUid.get("u2")!.title, "El reto termina mañana");
  assert.equal(byUid.get("u2")!.body, "Completa “Step it up” para ganar 50 puntos.");
});

test("run: one failing challenge does not stop the others; ids only in the log", async () => {
  const h = harness({
    challenges: [challenge(), challenge({ companyId: "c2", challengeId: "w2" })],
    members: { c1: ["u1"], c2: ["x1"] },
    submitted: {},
    failSubmissionsFor: "w46",
  });
  const stats = await h.run();
  assert.deepEqual(pushedTo(h.sent), ["x1"]);
  assert.equal(stats.failed, 1);
  assert.deepEqual(h.errors, [{ companyId: "c1", challengeId: "w46", error: "TypeError" }]);
});

test("run: one failing recipient does not stop the others", async () => {
  const delivered: string[] = [];
  const stats = await runChallengeEndingPushes({
    challenges: { endingBetween: async () => [challenge()] },
    members: { page: async () => ({ uids: ["u1", "u2", "u3"], last: null }) },
    submissions: { submittedAmong: async () => new Set() },
    now: () => NOW,
    deliver: async (request) => {
      if (request.recipients[0]!.uid === "u2") throw new Error("fcm down");
      delivered.push(request.recipients[0]!.uid);
    },
  });
  assert.deepEqual(delivered.sort(), ["u1", "u3"]);
  assert.deepEqual(stats, { challenges: 1, recipients: 3, delivered: 2, alreadySent: 0, failed: 1 });
});

test("run: untitled challenges are skipped", async () => {
  const h = harness({ challenges: [challenge({ title: "  " })], members: { c1: ["u1"] }, submitted: {} });
  const stats = await h.run();
  assert.equal(stats.challenges, 0);
  assert.equal(h.sent.length, 0);
});
