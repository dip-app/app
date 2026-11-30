import type { AdminStore, AdminTransaction, Doc } from "../../admin/application/ports";
import { paths } from "../../admin/domain/ops";
import { factsOf, guardAiPoints, inPointsRange, pointsLocked, rulePoints, POINTS_SOURCES, type PointsSource } from "../../organizer/domain/eventPoints";
import { validTimeZone } from "../domain/credits";
import { buildPointsInput, pointsSchema, POINTS_SYSTEM_PROMPT } from "../domain/eventPoints";
import { aiPaths, monthKey } from "../domain/paths";
import { costMicros, DECISION_MAX_INPUT_TOKENS } from "../domain/pricing";
import { addSpend, dayOfMonth, effectiveLimits, monthDocument, readMonth, RESERVATION_TTL_MS } from "../domain/quota";
import type { AiLog, AiSettings, LlmPort, LlmUsage, TagCatalog } from "./ports";

/**
 * Dipbot event points (docs/contracts/callables.md, "Event points"). createEventV1 (and a "Let Dipbot decide" reset, or a
 * draft edit while Dipbot owns the points) stores the rule value with source "fallback"; this service then asks the
 * model and stores its answer with source "dipbot". When the AI is off for the deployment or the company, over the
 * company's budget, or fails, the rule value is kept (source "fallback"), so an event never stays at 0 by accident.
 *
 * Idempotent and race-safe: the write is a transaction that only replaces the exact points it started from, only while
 * the source is still Dipbot's to change (never an organizer's override) and only before the event starts (check-ins
 * award points from then on). A retried or concurrent run finds nothing to do. It never touches the ledger.
 */
export interface EventPointsDeps {
  store: AdminStore;
  llm: LlmPort;
  catalog: TagCatalog;
  settings: AiSettings;
  /** Model id used for pricing (the adapter reads the same config). */
  model: string;
  maxOutputTokens: number;
  now: () => Date;
  log?: AiLog;
  /** Per-call deadline (default 20 s). */
  timeoutMs?: number;
}

export type PointsOutcome =
  | { kind: "assigned"; value: number; source: "dipbot" | "fallback"; rule: number; detail: string }
  | { kind: "skipped"; reason: "missing" | "not_eligible" | "started" | "not_scheduled" | "changed" | "unchanged" };

export interface AssignOptions {
  /** Backfill: also take events that have no points source yet and award 0 (created before Dipbot points). */
  includeUnassigned?: boolean;
  /** Backfill dry run: decide (rule only, no model call, no spend) and write nothing. */
  dryRun?: boolean;
}

interface StoredPoints {
  title: string; description: string; tagIds: string[]; startTime: Date; endTime: Date; costCents: number; isOutdoor: boolean;
  status: string; pointsValue: number; pointsSource: PointsSource | null; venue: { latitude?: number; longitude?: number } | null;
}

const isDate = (value: unknown): value is Date => value instanceof Date && Number.isFinite(value.getTime());

function readEvent(doc: Doc | null): StoredPoints | null {
  if (!doc || !isDate(doc.startTime) || !isDate(doc.endTime)) return null;
  const venue = typeof doc.venue === "object" && doc.venue !== null ? doc.venue as Record<string, unknown> : null;
  return {
    title: typeof doc.title === "string" ? doc.title : "",
    description: typeof doc.description === "string" ? doc.description : "",
    tagIds: Array.isArray(doc.tagIds) ? doc.tagIds.filter((id): id is string => typeof id === "string") : [],
    startTime: doc.startTime, endTime: doc.endTime,
    costCents: Number.isSafeInteger(doc.costCents) ? doc.costCents as number : 0,
    isOutdoor: doc.isOutdoor === true,
    status: typeof doc.status === "string" ? doc.status : "",
    pointsValue: Number.isSafeInteger(doc.pointsValue) ? doc.pointsValue as number : 0,
    pointsSource: POINTS_SOURCES.includes(doc.pointsSource as PointsSource) ? doc.pointsSource as PointsSource : null,
    venue: venue ? {
      ...(typeof venue.latitude === "number" ? { latitude: venue.latitude } : {}),
      ...(typeof venue.longitude === "number" ? { longitude: venue.longitude } : {}),
    } : null,
  };
}

/** Why this event is not Dipbot's to (re)score now, or null when it is. */
function ineligible(event: StoredPoints | null, now: Date, options: AssignOptions): Exclude<PointsOutcome, { kind: "assigned" }>["reason"] | null {
  if (!event) return "missing";
  if (event.status !== "scheduled") return "not_scheduled";
  if (pointsLocked(event.startTime, now)) return "started";
  const owned = event.pointsSource === "fallback" || (options.includeUnassigned === true && event.pointsSource === null && event.pointsValue === 0);
  return owned ? null : "not_eligible";
}

/** Worst case of one points call: the decision input bound and the step's output ceiling. */
export function pointsWorstCaseMicros(model: string, maxOutputTokens: number): number {
  return costMicros(model, { inputTokens: DECISION_MAX_INPUT_TOKENS, cachedInputTokens: 0, outputTokens: maxOutputTokens, reasoningTokens: 0 });
}

function put(tx: AdminTransaction, path: string, existing: Doc | null, data: Doc): void {
  if (existing) tx.update(path, data);
  else tx.create(path, data);
}

/**
 * Reserves the worst case on the company's AI month document (the same budget every Dipbot feature shares), under
 * `points_{eventId}` with uid "system". False when AI is off for the company or the reservation would pass the month
 * or day cap. Automatic points spend no Dipbot credits: the admin did not ask for them and a call costs a fraction of
 * a cent; real spend still counts toward the company's caps.
 */
async function reserve(deps: EventPointsDeps, companyId: string, key: string, worst: number, now: Date): Promise<boolean> {
  return deps.store.runTransaction(async tx => {
    const monthPath = aiPaths.month(companyId, monthKey(now));
    const [settingsDoc, monthDoc] = await tx.getMany([aiPaths.settings(companyId), monthPath]);
    const limits = effectiveLimits(deps.settings, settingsDoc ?? null);
    if (!limits.enabled) return false;
    const month = readMonth(monthDoc ?? null, now);
    const others = Object.entries(month.pending).filter(([k]) => k !== key).reduce((sum, [, r]) => sum + r.micros, 0);
    const monthLeft = limits.monthlyBudgetMicros - month.spentMicros - others;
    const dayLeft = limits.dailyBudgetMicros - (month.days[dayOfMonth(now)]?.spentMicros ?? 0) - others;
    if (monthLeft < worst || dayLeft < worst) return false;
    month.pending[key] = { uid: "system", micros: worst, expiresAt: new Date(now.getTime() + RESERVATION_TTL_MS) };
    put(tx, monthPath, monthDoc ?? null, monthDocument(month));
    return true;
  });
}

async function settle(deps: EventPointsDeps, companyId: string, key: string, usage: LlmUsage | null, model: string, now: Date): Promise<void> {
  await deps.store.runTransaction(async tx => {
    const monthPath = aiPaths.month(companyId, monthKey(now));
    const monthDoc = await tx.get(monthPath);
    const month = readMonth(monthDoc ?? null, now);
    delete month.pending[key];
    const spent = usage ? costMicros(model, usage) : 0;
    addSpend(month, dayOfMonth(now), { spentMicros: spent, inputTokens: usage?.inputTokens ?? 0, outputTokens: usage?.outputTokens ?? 0 });
    put(tx, monthPath, monthDoc ?? null, monthDocument(month));
  });
}

/** Asks the model; null (and a reason) when it is off, over budget or fails. Spend is always settled. */
async function askDipbot(deps: EventPointsDeps, companyId: string, eventId: string, event: StoredPoints, facts: ReturnType<typeof factsOf>, rule: number, now: Date)
  : Promise<{ value: number | null; detail: string }> {
  if (deps.settings.eventPoints?.enabled !== true) return { value: null, detail: "ai_off" };
  const key = `points_${eventId}`;
  const worst = pointsWorstCaseMicros(deps.model, deps.maxOutputTokens);
  if (!(await reserve(deps, companyId, key, worst, now))) return { value: null, detail: "ai_off_or_budget" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? 20_000);
  let usage: LlmUsage | null = null;
  let model = deps.model;
  try {
    const outcome = await deps.llm.generate({
      step: "eventPoints", instructions: POINTS_SYSTEM_PROMPT, input: buildPointsInput({ title: event.title, description: event.description, facts, rule }),
      schema: pointsSchema, schemaName: "event_points", maxOutputTokens: deps.maxOutputTokens, signal: controller.signal,
    });
    usage = outcome.usage;
    model = outcome.model || model;
    if (outcome.kind !== "ok") return { value: null, detail: `model_${outcome.kind}` };
    return { value: guardAiPoints(outcome.value.points, rule), detail: "model_ok" };
  } catch (error) {
    // A timeout or 5xx may still have been billed: charge the reserved worst case, like the other Dipbot steps.
    if (!usage) usage = { inputTokens: DECISION_MAX_INPUT_TOKENS, cachedInputTokens: 0, outputTokens: deps.maxOutputTokens, reasoningTokens: 0 };
    return { value: null, detail: error instanceof Error ? error.name : "unknown" };
  } finally {
    clearTimeout(timer);
    try { await settle(deps, companyId, key, usage, model, deps.now()); } catch { /* the reservation expires on its own */ }
  }
}

/** Assigns Dipbot points to one event (see the module comment). Never throws for an AI failure; the rule value stays. */
export async function assignEventPoints(deps: EventPointsDeps, companyId: string, eventId: string, options: AssignOptions = {}): Promise<PointsOutcome> {
  const now = deps.now();
  const eventPath = paths.event(companyId, eventId);
  const [eventDoc, emailDoc] = await Promise.all([deps.store.getDoc(eventPath), deps.store.getDoc(aiPaths.emailSettings(companyId))]);
  const event = readEvent(eventDoc);
  const skip = ineligible(event, now, options);
  if (skip || !event) return { kind: "skipped", reason: skip ?? "missing" };
  const names = new Map((await deps.catalog.list()).map(tag => [tag.id, tag.name]));
  const facts = factsOf(event, event.tagIds.flatMap(id => names.get(id) ?? []), validTimeZone(emailDoc?.timeZone));
  const rule = rulePoints(facts);
  if (options.dryRun) return { kind: "assigned", value: rule, source: "fallback", rule, detail: "dry_run" };

  const answer = await askDipbot(deps, companyId, eventId, event, facts, rule, now);
  const next = answer.value !== null && inPointsRange(answer.value)
    ? { value: answer.value, source: "dipbot" as const } : { value: rule, source: "fallback" as const };
  const written = await deps.store.runTransaction(async tx => {
    const current = readEvent(await tx.get(eventPath));
    const reason = ineligible(current, deps.now(), options);
    if (reason || !current) return reason ?? "missing";
    // Someone changed the points while the model was thinking (an override, a reset or another run): leave them.
    if (current.pointsValue !== event.pointsValue || current.pointsSource !== event.pointsSource) return "changed";
    if (current.pointsValue === next.value && current.pointsSource === next.source) return "unchanged";
    tx.update(eventPath, { pointsValue: next.value, pointsSource: next.source });
    return null;
  });
  deps.log?.("ai.event_points", {
    companyId, eventId, outcome: written ?? "assigned", source: next.source, points: next.value, rule, detail: answer.detail, model: deps.model,
  });
  if (written) return { kind: "skipped", reason: written };
  return { kind: "assigned", ...next, rule, detail: answer.detail };
}
