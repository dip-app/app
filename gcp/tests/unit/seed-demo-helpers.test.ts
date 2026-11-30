import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  backdateTargets, checkInTime, chatTime, commentTime, isPast, jitter, nyDate, nyInstant, photoTime, pickMembers, requestId, reviewTime, rsvpTime,
  undoOrder, undoSummary, type Manifest,
} from "../../scripts/seed-demo-helpers";
import { CHALLENGES, EVENTS, MEMBERS } from "../../scripts/demo-content/developer-team-winter-2026";

const iso = (d: Date) => d.toISOString().replace(".000Z", "Z");

test("nyInstant converts New York wall clock across DST", () => {
  assert.equal(iso(nyInstant("2026-12-01", "12:00")), "2026-12-01T17:00:00Z");
  assert.equal(iso(nyInstant("2026-10-31", "12:00")), "2026-10-31T16:00:00Z");
  assert.equal(iso(nyInstant("2026-11-01", "12:00")), "2026-11-01T17:00:00Z");
  assert.equal(iso(nyInstant("2027-03-14", "12:00")), "2027-03-14T16:00:00Z");
  assert.equal(nyDate(nyInstant("2026-12-06", "23:30")), "2026-12-06");
});

test("requestId is deterministic, UUID-shaped and key specific", () => {
  const a = requestId("C", "k");
  assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(a, requestId("C", "k"));
  assert.notEqual(a, requestId("C", "k2"));
  assert.notEqual(a, requestId("D", "k"));
});

test("pickMembers is stable, distinct, sized and always includes required members", () => {
  const first = pickMembers("event-1", 6, MEMBERS, ["maya-patel", "ryan-doyle"]);
  assert.deepEqual(first.map((m) => m.slug), pickMembers("event-1", 6, MEMBERS, ["maya-patel", "ryan-doyle"]).map((m) => m.slug));
  assert.equal(first.length, 6);
  assert.equal(new Set(first.map((m) => m.slug)).size, 6);
  assert.ok(first.some((m) => m.slug === "maya-patel") && first.some((m) => m.slug === "ryan-doyle"));
  assert.equal(pickMembers("x", 99, MEMBERS).length, MEMBERS.length);
  // More required members than n: all required are kept, nobody else is added.
  assert.equal(pickMembers("x", 1, MEMBERS, ["maya-patel", "ryan-doyle"]).length, 2);
  assert.notDeepEqual(pickMembers("a", 5, MEMBERS).map((m) => m.slug), pickMembers("b", 5, MEMBERS).map((m) => m.slug));
});

test("demo content: RSVP counts fit capacity, events avoid Dec 24, Dec 25 and Jan 1, themes start on Mondays", () => {
  for (const e of EVENTS) {
    assert.ok(e.going <= e.capacity && e.going <= MEMBERS.length, e.id);
    assert.ok(!["2026-12-24", "2026-12-25", "2027-01-01"].includes(e.date), `${e.id} on a holiday`);
    assert.ok(nyInstant(e.date, e.start) < nyInstant(e.date, e.end), e.id);
    assert.ok(e.date >= "2026-12-01" && e.date <= "2027-01-09", e.id);
    for (const [slug] of e.chat ?? []) assert.ok(MEMBERS.some((m) => m.slug === slug), `${e.id} chat author ${slug}`);
  }
  assert.equal(new Set(EVENTS.map((e) => e.id)).size, EVENTS.length);
  for (const c of CHALLENGES) assert.equal(new Date(`${c.weekStart}T12:00:00Z`).getUTCDay(), 1, c.id);
  assert.deepEqual(CHALLENGES.map((c) => c.weekStart), ["2026-11-30", "2026-12-07", "2026-12-14", "2026-12-21", "2026-12-28", "2027-01-04"]);
});

const START = new Date("2026-11-19T17:00:00Z"), END = new Date("2026-11-19T18:30:00Z");

test("rsvpTime lands 2 to 6 days before the start, deterministically, and respects the join date", () => {
  for (let i = 0; i < 40; i += 1) {
    const { at, clamped } = rsvpTime(START, `k${i}`);
    const days = (START.getTime() - at.getTime()) / 86_400_000;
    assert.ok(days > 1.7 && days < 6.3 && !clamped, `${days}`);
  }
  assert.equal(rsvpTime(START, "a").at.getTime(), rsvpTime(START, "a").at.getTime());
  const late = rsvpTime(START, "a", new Date("2026-11-18T12:00:00Z"));
  assert.ok(late.clamped && late.at.getTime() > Date.parse("2026-11-18T12:00:00Z") && late.at < START);
  assert.ok(rsvpTime(START, "a", new Date("2026-11-19T16:30:00Z")).at.getTime() <= START.getTime() - 3_600_000);
});

test("check-in, photo, comment, chat and review times follow the event", () => {
  for (let i = 0; i < 40; i += 1) {
    const c = checkInTime(START, `k${i}`).getTime() - START.getTime();
    assert.ok(c >= 60_000 && c <= 9 * 60_000);
    const p = photoTime(START, END, `k${i}`);
    assert.ok(p.getTime() >= START.getTime() + 15 * 60_000 && p.getTime() < END.getTime());
  }
  const short = photoTime(START, new Date(START.getTime() + 20 * 60_000), "s");
  assert.ok(short.getTime() > START.getTime() && short.getTime() < START.getTime() + 20 * 60_000 + 60_000);
  const photoAt = new Date("2026-11-19T18:00:00Z");
  assert.equal(commentTime(new Date("2026-11-19T19:00:00Z"), photoAt, END, "c").moved, false);
  const moved = commentTime(new Date("2026-11-30T15:00:00Z"), photoAt, END, "c");
  assert.ok(moved.moved && moved.at > END && moved.at.getTime() < END.getTime() + 4 * 3_600_000);
  assert.ok(commentTime(new Date("2026-11-19T17:30:00Z"), photoAt, END, "c").moved, "before the photo moves");
  assert.equal(chatTime(new Date("2026-11-18T10:00:00Z"), START, END, "m").moved, false);
  const chat = chatTime(new Date("2026-11-30T15:00:00Z"), START, END, "m");
  assert.ok(chat.moved && chat.at < START && START.getTime() - chat.at.getTime() < 24 * 3_600_000);
  const review = reviewTime(new Date("2026-11-10T12:40:00Z"), "r").getTime() - Date.parse("2026-11-10T12:40:00Z");
  assert.ok(review >= 3_600_000 && review < 6 * 3_600_000);
  assert.equal(jitter("x", 7), jitter("x", 7));
  assert.ok(isPast(END, new Date("2026-11-30T00:00:00Z")) && !isPast(END, new Date("2026-11-19T18:00:00Z")));
});

const C = "co";
const manifest: Manifest = {
  project: "p", companyId: C, actingAdmin: "a", script: "s", startedAt: "t",
  created: [
    `companies/${C}/events/old/photos/seed-demo-ann_0`, `companies/${C}/events/old/photos/seed-demo-ann_0/comments/seed-c1`,
    `companies/${C}/events/old/messages/seed-m1`, `companies/${C}/events/new/messages/seed-m2`, `companies/${C}/events/old`,
    `companies/${C}/challenges/ch1/submissions/ch1_seed-demo-ann`, `companies/${C}/challenges/ch1`, `companies/other/events/old/messages/seed-m3`,
  ],
  storage: ["a", "b"],
  rsvps: [
    { path: `companies/${C}/events/old/rsvps/seed-demo-ann`, eventId: "old", existingEvent: true },
    { path: `companies/${C}/events/new/rsvps/seed-demo-ann`, eventId: "new", existingEvent: false },
  ],
  points: [
    { uid: "seed-demo-ann", amount: 25, ledger: `companies/${C}/pointTransactions/attendance_old_seed-demo-ann` },
    { uid: "seed-demo-ann", amount: 25, ledger: `companies/${C}/pointTransactions/attendance_new_seed-demo-ann` },
    { uid: "seed-demo-ann", amount: 50, ledger: `companies/${C}/pointTransactions/challenge_ch1_seed-demo-ann` },
  ],
  notes: [],
};

test("backdateTargets selects only manifest documents on pre-existing events and theme entries", () => {
  const t = backdateTargets(manifest);
  assert.deepEqual(t.rsvps.map((r) => r.uid), ["seed-demo-ann"]);
  assert.deepEqual(t.photos.map((p) => [p.eventId, p.photoId, p.uploaderUid]), [["old", "seed-demo-ann_0", "seed-demo-ann"]]);
  assert.deepEqual(t.comments.map((c) => c.photoId), ["seed-demo-ann_0"]);
  assert.deepEqual(t.messages.map((m) => m.path), [`companies/${C}/events/old/messages/seed-m1`]);
  assert.deepEqual(t.submissions.map((s) => [s.challengeId, s.uid]), [["ch1", "seed-demo-ann"]]);
  assert.deepEqual(t.ledgers.map((l) => [l.kind, l.sourceId]), [["attendance", "old"], ["challenge", "ch1"]]);
});

test("undo helpers summarize and order the manifest, newest first without duplicates", () => {
  assert.equal(undoSummary(manifest), "undo: 2 RSVPs, 3 point awards, 8 documents, 2 objects");
  assert.deepEqual(undoOrder(["a", "b", "a", "c"]), ["c", "b", "a"]);
  assert.deepEqual(undoOrder([]), []);
});
