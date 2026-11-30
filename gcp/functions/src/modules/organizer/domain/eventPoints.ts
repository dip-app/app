/**
 * Event attendance points (docs/contracts/callables.md, "Event points"). Dipbot owns `pointsValue` until a person sets it:
 * the server writes this deterministic rule value at create (source "fallback"), then the AI step refines it. The rule is
 * also the value whenever the AI is off, over budget or fails, so a new event never stays at 0 by accident.
 *
 * Scale (consistent with the existing rewards): seeded events award 20 to 30 points and a weekly theme 50 to 100 for a
 * week of effort, so one event lands between 10 and 100 in steps of 5, most between 15 and 40.
 */
export const EVENT_POINTS = {
  /** Dipbot and the rule stay inside this range, in steps of `step`. */
  min: 10,
  max: 100,
  step: 5,
  /** An organizer override may also be 0 (no points) and goes up to `overrideMax`, any whole number. */
  overrideMin: 0,
  overrideMax: 200,
  /** The AI answer is kept within this many points (two steps) of the rule value, so a prompt in the title cannot inflate it
   * and a generous drafting model (gpt-4o-mini gave 45-minute lunches 25 points in the eval) stays on the company scale. */
  aiBand: 10,
} as const;

export type PointsSource = "dipbot" | "fallback" | "admin";
export const POINTS_SOURCES: readonly PointsSource[] = ["dipbot", "fallback", "admin"];

/** What the rule (and the AI step) look at. Times are the event's local wall clock. */
export interface PointsFacts {
  durationMinutes: number;
  /** 0 = Sunday ... 6 = Saturday, local. */
  weekday: number;
  /** Local start hour, 0 to 23. */
  startHour: number;
  costCents: number;
  isOutdoor: boolean;
  /** Catalog tag names (production tag ids are opaque, so the rule matches names). */
  tagNames: readonly string[];
}

const ACTIVE = /fitness|sport|energetic|active|athlet|deporte|activo|en[eé]rg/i;
const GIVING = /volunteer|voluntari|community|comunidad/i;
const OUTDOOR = /outdoor|aire libre|nature|naturaleza/i;

export const roundToStep = (value: number) => Math.round(value / EVENT_POINTS.step) * EVENT_POINTS.step;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** A valid Dipbot or rule value: inside the range and a multiple of the step. */
export function inPointsRange(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= EVENT_POINTS.min && value <= EVENT_POINTS.max && value % EVENT_POINTS.step === 0;
}

/**
 * The deterministic rule: length sets the base, effort and giving add a little, own time (evenings, weekends) adds 5 and
 * so does a real ticket price. Examples: a one-hour lunch talk 15, an after-work skate 35, a Saturday food bank shift 40.
 */
export function rulePoints(facts: PointsFacts): number {
  const minutes = Number.isFinite(facts.durationMinutes) ? facts.durationMinutes : 60;
  const base = minutes <= 45 ? 10 : minutes <= 75 ? 15 : minutes <= 120 ? 20 : minutes <= 180 ? 25 : minutes <= 300 ? 35 : 45;
  const names = facts.tagNames.join(" ");
  let effort = 0;
  if (ACTIVE.test(names)) effort += 5;
  if (/energetic|en[eé]rg/i.test(names) && /fitness|sport/i.test(names)) effort += 5;
  if (GIVING.test(names)) effort += 10;
  if (facts.isOutdoor || OUTDOOR.test(names)) effort += 5;
  const weekend = facts.weekday === 0 || facts.weekday === 6;
  const ownTime = weekend || facts.startHour >= 17 || facts.startHour < 8 ? 5 : 0;
  const ticket = facts.costCents >= 1500 ? 5 : 0;
  return clamp(roundToStep(base + Math.min(effort, 15) + ownTime + ticket), EVENT_POINTS.min, EVENT_POINTS.max);
}

/** The AI's number made safe: rounded to the step, kept within `aiBand` of the rule and inside the range. */
export function guardAiPoints(answer: unknown, rule: number): number {
  if (typeof answer !== "number" || !Number.isFinite(answer)) return rule;
  const near = clamp(roundToStep(answer), rule - EVENT_POINTS.aiBand, rule + EVENT_POINTS.aiBand);
  return clamp(near, EVENT_POINTS.min, EVENT_POINTS.max);
}

/** Offset in minutes of a time zone at an instant (local minus UTC). */
function zoneOffsetMinutes(at: Date, timeZone: string): number {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric",
  }).formatToParts(at).map(p => [p.type, p.value]));
  const local = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute));
  return Math.round((local - Math.floor(at.getTime() / 60_000) * 60_000) / 60_000);
}

/** The product's home zone when nothing better is known (the pilot companies are in Pittsburgh). */
export const DEFAULT_POINTS_TIME_ZONE = "America/New_York";

/**
 * Local weekday and hour of an instant: the company's time zone when known, else the venue's longitude (15 degrees an
 * hour, no daylight saving: good enough for a daypart), else the default zone. 0/0 coordinates count as unknown.
 */
export function localClock(at: Date, options: { timeZone?: string | null; longitude?: number | null; latitude?: number | null } = {}): { weekday: number; hour: number } {
  let offset: number;
  if (options.timeZone) {
    try { offset = zoneOffsetMinutes(at, options.timeZone); } catch { offset = zoneOffsetMinutes(at, DEFAULT_POINTS_TIME_ZONE); }
  } else if (typeof options.longitude === "number" && Number.isFinite(options.longitude) && !(options.longitude === 0 && (options.latitude ?? 0) === 0)) {
    offset = Math.round(options.longitude / 15) * 60;
  } else {
    offset = zoneOffsetMinutes(at, DEFAULT_POINTS_TIME_ZONE);
  }
  const local = new Date(at.getTime() + offset * 60_000);
  return { weekday: local.getUTCDay(), hour: local.getUTCHours() };
}

/** Facts of a stored or submitted event. */
export function factsOf(event: {
  startTime: Date; endTime: Date; costCents: number; isOutdoor: boolean; venue?: { latitude?: number; longitude?: number } | null;
}, tagNames: readonly string[], timeZone?: string | null): PointsFacts {
  const clock = localClock(event.startTime, { timeZone: timeZone ?? null, longitude: event.venue?.longitude ?? null, latitude: event.venue?.latitude ?? null });
  return {
    durationMinutes: Math.max(0, Math.round((event.endTime.getTime() - event.startTime.getTime()) / 60_000)),
    weekday: clock.weekday, startHour: clock.hour, costCents: Math.max(0, event.costCents), isOutdoor: event.isOutdoor, tagNames,
  };
}

/** Local clock of a Dipbot draft's daypart (drafts have no exact time yet). */
export const DAYPART_CLOCK: Readonly<Record<string, { weekday: number; hour: number }>> = {
  weekday_morning: { weekday: 3, hour: 9 },
  weekday_lunch: { weekday: 3, hour: 12 },
  weekday_afternoon: { weekday: 3, hour: 15 },
  after_work: { weekday: 3, hour: 18 },
  weekend_daytime: { weekday: 6, hour: 11 },
  weekend_evening: { weekday: 6, hour: 18 },
};

/** True once points can no longer change: check-ins (which award points) are possible from the start time on. */
export function pointsLocked(startTime: Date, now: Date): boolean {
  return startTime.getTime() <= now.getTime();
}
