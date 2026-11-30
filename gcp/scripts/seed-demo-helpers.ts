/**
 * Pure helpers of gcp/scripts/seed-demo-company.ts (no Firebase imports, no side effects), unit-tested in
 * gcp/tests/unit/seed-demo-helpers.test.ts. Everything here is deterministic so reruns and dry runs agree.
 */
import { createHash } from "node:crypto";
import type { DemoMember } from "./demo-content/developer-team-winter-2026";

export const ZONE = "America/New_York";
const MIN = 60_000, HOUR = 3_600_000, DAY = 86_400_000;

/** UTC instant of a New York wall-clock time. */
export function nyInstant(date: string, time: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const offset = (ms: number) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: ZONE, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - ms;
  };
  let instant = guess - offset(guess);
  instant = guess - offset(instant);
  return new Date(instant);
}

/** Deterministic request id (UUID-shaped) so a rerun replays the receipt instead of creating twice. */
export function requestId(companyId: string, key: string): string {
  const h = createHash("sha256").update(`demo-seed:${companyId}:${key}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** Stable pseudo-random pick of n members for a key (deterministic across reruns); `required` slugs are always included. */
export function pickMembers(key: string, n: number, pool: readonly DemoMember[], required: readonly string[] = []): DemoMember[] {
  const ranked = [...pool].sort((a, b) => createHash("sha1").update(key + a.slug).digest("hex").localeCompare(createHash("sha1").update(key + b.slug).digest("hex")));
  const chosen = pool.filter((m) => required.includes(m.slug));
  for (const m of ranked) { if (chosen.length >= Math.max(n, chosen.length)) break; if (!chosen.includes(m)) chosen.push(m); }
  return chosen;
}

/** Local New York date (yyyy-mm-dd) of an instant. */
export function nyDate(instant: Date): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(instant).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

/** Stable integer in [0, n) for a key. */
export function jitter(key: string, n: number): number {
  return createHash("sha1").update(key).digest().readUInt32BE(0) % n;
}

export interface Manifest {
  project: string; companyId: string; actingAdmin: string; script: string; startedAt: string;
  created: string[]; storage: string[]; rsvps: { path: string; eventId: string; existingEvent: boolean }[];
  points: { uid: string; amount: number; ledger: string }[]; notes: string[];
}

/** One-line summary printed by --undo. */
export function undoSummary(m: Pick<Manifest, "rsvps" | "points" | "created" | "storage">): string {
  return `undo: ${m.rsvps.length} RSVPs, ${m.points.length} point awards, ${m.created.length} documents, ${m.storage.length} objects`;
}

/** Order an undo deletes created documents in: newest first, so children go before parents; duplicates removed. */
export function undoOrder(created: readonly string[]): string[] {
  return [...new Set(created)].reverse();
}

/** Manifest documents grouped by what the backdate step moves. Only paths listed in the manifest are ever returned. */
export interface BackdateTargets {
  /** RSVPs on events that existed before the seed. */
  rsvps: { path: string; eventId: string; uid: string }[];
  photos: { path: string; eventId: string; photoId: string; uploaderUid: string }[];
  comments: { path: string; eventId: string; photoId: string }[];
  messages: { path: string; eventId: string }[];
  /** Point ledger entries keyed to their source (event attendance or a theme approval). */
  ledgers: { path: string; kind: "attendance" | "challenge"; sourceId: string; uid: string }[];
  submissions: { path: string; challengeId: string; uid: string }[];
}

export function backdateTargets(m: Manifest): BackdateTargets {
  const C = m.companyId;
  const existing = new Set(m.rsvps.filter((r) => r.existingEvent).map((r) => r.eventId));
  const out: BackdateTargets = { rsvps: [], photos: [], comments: [], messages: [], ledgers: [], submissions: [] };
  for (const r of m.rsvps) if (r.existingEvent) out.rsvps.push({ path: r.path, eventId: r.eventId, uid: r.path.split("/").pop()! });
  for (const path of m.created) {
    const s = path.split("/");
    if (s[0] !== "companies" || s[1] !== C) continue;
    if (s[2] === "events" && s.length === 6 && s[4] === "photos" && existing.has(s[3])) {
      out.photos.push({ path, eventId: s[3], photoId: s[5], uploaderUid: s[5].replace(/_\d+$/, "") });
    } else if (s[2] === "events" && s.length === 8 && s[4] === "photos" && s[6] === "comments" && existing.has(s[3])) {
      out.comments.push({ path, eventId: s[3], photoId: s[5] });
    } else if (s[2] === "events" && s.length === 6 && s[4] === "messages" && existing.has(s[3])) {
      out.messages.push({ path, eventId: s[3] });
    } else if (s[2] === "challenges" && s.length === 6 && s[4] === "submissions") {
      out.submissions.push({ path, challengeId: s[3], uid: s[5].slice(s[3].length + 1) });
    }
  }
  for (const p of m.points) {
    const id = p.ledger.split("/").pop()!;
    const att = /^attendance_(.+)_(seed-demo-.+)$/.exec(id);
    const chal = /^challenge_(.+)_(seed-demo-.+)$/.exec(id);
    if (att && existing.has(att[1])) out.ledgers.push({ path: p.ledger, kind: "attendance", sourceId: att[1], uid: p.uid });
    else if (chal) out.ledgers.push({ path: p.ledger, kind: "challenge", sourceId: chal[1], uid: p.uid });
  }
  return out;
}

/** RSVP time: two to six days before the event start (spread over the day), never before the member joined. */
export function rsvpTime(eventStart: Date, key: string, joinedAt?: Date): { at: Date; clamped: boolean } {
  const daysBefore = 2 + jitter(`rsvp-day:${key}`, 5);
  let at = new Date(eventStart.getTime() - daysBefore * DAY + (jitter(`rsvp-min:${key}`, 10 * 60) - 5 * 60) * MIN);
  let clamped = false;
  const latest = eventStart.getTime() - HOUR;
  if (joinedAt && at.getTime() < joinedAt.getTime() + HOUR) {
    // Joined late: RSVP shortly after joining (or just before the event when they joined within the last hour).
    at = new Date(Math.min(joinedAt.getTime() + HOUR + jitter(`rsvp-late:${key}`, 6 * 60) * MIN, latest));
    clamped = true;
  }
  return { at: new Date(Math.min(at.getTime(), latest)), clamped };
}

/** Check-in time: within the first ten minutes of the event. */
export function checkInTime(eventStart: Date, key: string): Date {
  return new Date(eventStart.getTime() + (1 + jitter(`checkin:${key}`, 9)) * MIN);
}

/** Album photo time: during the event, after the first quarter of it, leaving room before it ends. */
export function photoTime(eventStart: Date, eventEnd: Date, key: string): Date {
  const span = Math.max(eventEnd.getTime() - eventStart.getTime(), 30 * MIN);
  const from = Math.min(15 * MIN, span / 4);
  const room = Math.max(span - from - 5 * MIN, MIN);
  return new Date(eventStart.getTime() + from + jitter(`photo:${key}`, Math.floor(room / MIN)) * MIN);
}

/** Keep `current` if it lies in [min, max]; otherwise return `fallback`. Returns whether it moved. */
export function keepOrMove(current: Date | null, min: Date, max: Date, fallback: Date): { at: Date; moved: boolean } {
  if (current && current.getTime() >= min.getTime() && current.getTime() <= max.getTime()) return { at: current, moved: false };
  return { at: fallback, moved: true };
}

/** Chat before or during the event: kept inside [start - 7 days, end]; otherwise a few hours to a day before the start. */
export function chatTime(current: Date | null, eventStart: Date, eventEnd: Date, key: string): { at: Date; moved: boolean } {
  const fallback = new Date(eventStart.getTime() - (30 + jitter(`chat:${key}`, 22 * 60)) * MIN);
  return keepOrMove(current, new Date(eventStart.getTime() - 7 * DAY), eventEnd, fallback);
}

/** Photo comment: after the photo and within three days of the event end; otherwise 20 to 200 minutes after the end. */
export function commentTime(current: Date | null, photoAt: Date, eventEnd: Date, key: string): { at: Date; moved: boolean } {
  const fallbackBase = Math.max(eventEnd.getTime(), photoAt.getTime()) + (20 + jitter(`comment:${key}`, 180)) * MIN;
  return keepOrMove(current, new Date(photoAt.getTime() + MIN), new Date(eventEnd.getTime() + 3 * DAY), new Date(fallbackBase));
}

/** Theme entry review (approval) lands one to six hours after the entry. */
export function reviewTime(submittedAt: Date, key: string): Date {
  return new Date(submittedAt.getTime() + (HOUR + jitter(`review:${key}`, 5 * 60) * MIN));
}

/** Only events that have ended are backdated; upcoming events keep their (present-day) activity. */
export function isPast(eventEnd: Date, now: Date): boolean {
  return eventEnd.getTime() < now.getTime();
}
