import { createHash } from "node:crypto";

/**
 * "Challenge ends tomorrow" push (docs/design/push-catalog.md row 17). A daily job at 10:00 America/New_York, the zone
 * weekly windows are defined in (iOS `DIPChallengeProjection.displayTimeZone`; there is no per-company zone yet). A
 * challenge is due when its last day, the calendar day of its last instant (`endDate - 1 s`, the same rule the app uses
 * for "Nov 9 - Nov 15"), is tomorrow in that zone. Each challenge's last day is "tomorrow" on exactly one daily run, so
 * the copy is always true and DST never opens a gap; the per-user receipt, not this window, enforces exactly-once.
 */
export const CHALLENGE_ENDING_SCHEDULE = "every day 10:00";
export const CHALLENGE_ENDING_TIME_ZONE = "America/New_York";

const DAY_MS = 86_400_000;
/** How far ahead the store query reaches; the calendar-day rule then narrows it (tomorrow ends at most ~62 h after a 10:00 run). */
export const CHALLENGE_ENDING_LOOKAHEAD_MS = 3 * DAY_MS;

/** "YYYY-MM-DD" of an instant in a time zone. */
export function calendarDay(at: Date, timeZone: string = CHALLENGE_ENDING_TIME_ZONE): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(at);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function nextDay(day: string): string {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, date + 1)).toISOString().slice(0, 10);
}

/** True when the challenge is open now and its last day is tomorrow in `timeZone`. */
export function endsTomorrow(window: { startDate: Date; endDate: Date }, now: Date, timeZone: string = CHALLENGE_ENDING_TIME_ZONE): boolean {
  if (window.startDate.getTime() > now.getTime() || window.endDate.getTime() <= now.getTime()) return false;
  const lastInstant = new Date(Math.max(window.startDate.getTime(), window.endDate.getTime() - 1000));
  return calendarDay(lastInstant, timeZone) === nextDay(calendarDay(now, timeZone));
}

/**
 * Receipt (and notification) id: one per challenge and recipient. Hashed because Firebase uids and challenge ids are
 * each up to 128 characters, which would exceed the router's 200-character id limit together.
 */
export function challengeEndingId(challengeId: string, uid: string): string {
  return `challenge_ending_${createHash("sha256").update(`${challengeId}/${uid}`, "utf8").digest("hex").slice(0, 40)}`;
}
