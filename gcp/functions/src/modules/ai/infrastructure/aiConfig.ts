import { DEFAULT_LIVE_COVER_CONFIG, type LiveCoverConfig } from "../../covers/application/livePorts";
import { DEFAULT_MAX_CANDIDATES, DEFAULT_MAX_OPTIONS_PER_CALL, type CoverPickLimits } from "../../covers/domain/shortlist";
import { outputCeiling } from "../domain/pricing";

/**
 * The ONE place that names providers and model ids per step. Everything else (adapters, settings, pricing) reads this
 * module, so swapping a model is an environment change, not a code change.
 */
export type Effort = "minimal" | "low" | "medium" | "high" | "xhigh";
type DecisionProvider = "jev" | "openai-mini";

/**
 * `effort` is sent only to reasoning models and `temperature` only to non-reasoning models (each family rejects the
 * other parameter); `maxOutputTokens` follows the model family (domain/pricing.ts, outputCeiling).
 */
interface GenerateConfig { provider: "openai"; model: string; effort: Effort; temperature: number; maxOutputTokens: number }
interface DecisionStepConfig {
  /** "jev" (default) uses Jev whenever JEV_API_KEY holds a real value; "openai-mini" forces the OpenAI model. */
  provider: DecisionProvider;
  /** OpenAI model used when the provider is "openai-mini", when Jev has no key, and when a Jev call fails. */
  openaiModel: string;
  effort: Effort;
  temperature: number;
  maxOutputTokens: number;
  jevModel: string;
}

export interface AiConfig {
  generate: GenerateConfig;
  triage: DecisionStepConfig;
  draftCheck: DecisionStepConfig;
  /** Picks a cover from the cover library shortlist (Choice question); the heuristic answer is the lexical top. */
  coverPick: DecisionStepConfig & CoverPickLimits;
  /** Ranks venue search results around the office (Choice question); the heuristic answer is the heuristic order. */
  venuePick: DecisionStepConfig;
  /** Live Pixabay cover fallback of "Let Dipbot choose" (AI_COVER_LIVE_*). */
  coverLive: LiveCoverConfig;
  moderation: { model: string };
  /** Dipbot daily ideas: the tool-using agent (OpenAI Responses API, function calling and strict structured output). */
  ideas: { model: string; effort: Effort; temperature: number };
  /** Dipbot Suggest theme: the same kind of tool-using agent (function calling and strict structured output). */
  themeSuggest: { model: string; effort: Effort; temperature: number };
  /** Dipbot event points: one small structured-output call after an event is created (AI_MODEL_EVENT_POINTS). */
  eventPoints: { model: string; effort: Effort; temperature: number; maxOutputTokens: number };
}

/**
 * Defaults (owner decision, issue #260, December 2026): gpt-6-luna for every OpenAI step. gpt-4o-mini (the November 17
 * default) shuts down on January 14, 2027; gpt-6-luna is OpenAI's named replacement and was the best-judged, fastest
 * and cheapest model of the Dipbot comparison (docs/design/polish-2026-11/dipbot.md). It is a reasoning model, so the
 * reasoning parameters and larger output ceilings apply automatically (`outputCeiling`).
 */
export const DEFAULT_GENERATE_MODEL = "gpt-6-luna";
export const DEFAULT_DECISION_MODEL = "gpt-6-luna";
const DEFAULT_JEV_MODEL = "jev-latest";
/** Event points (owner decision, November 30, 2026): the same model. */
const DEFAULT_EVENT_POINTS_MODEL = DEFAULT_DECISION_MODEL;
/** Low temperatures: a little variety for drafting, none for typed decisions. */
const GENERATE_TEMPERATURE = 0.3;
const DECISION_TEMPERATURE = 0;
/** Some variety for daily ideas (non-reasoning models only). */
export const IDEAS_TEMPERATURE = 0.4;

/** Model ids verified on November 17, 2026 (documentation only; nothing validates against this list). */
const KNOWN_MODELS = {
  openai: [
    "gpt-4o-mini", "gpt-4.1-mini", "gpt-5-nano", "gpt-5-mini", "gpt-6-astra", "gpt-6.1-sol", "gpt-6.1-terra", "gpt-6-luna", "gpt-6-sol", "gpt-5.6-sol", "gpt-5.6-terra",
    "gpt-5.6-luna", "gpt-5.5", "gpt-5.4", "gpt-5.4-mini", "gpt-5.4-nano", "omni-moderation-latest",
  ],
  typesafe: ["jev-latest", "jev-1.13.0"],
  notes: "jev-latest is jev-1.14.0. gpt-4o-mini and gpt-4.1-mini shut down January 14, 2027; gpt-5-nano and gpt-5-mini December 11, 2026.",
} as const;

const EFFORTS: readonly Effort[] = ["minimal", "low", "medium", "high", "xhigh"];
const PROVIDERS: readonly DecisionProvider[] = ["jev", "openai-mini"];


function positive(raw: string | undefined, fallback: number): number {
  const value = Number(raw?.trim());
  return Number.isInteger(value) && value >= 2 ? value : fallback;
}

/** Integer within [min, max]; anything else (missing, fractional, out of range) falls back to the default. */
function bounded(raw: string | undefined, fallback: number, min: number, max: number): number {
  const value = Number(raw?.trim());
  return raw?.trim() && Number.isInteger(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

function text(raw: string | undefined, fallback: string): string {
  const value = raw?.trim();
  return value ? value : fallback;
}

function effort(raw: string | undefined, fallback: Effort): Effort {
  const value = raw?.trim().toLowerCase();
  return EFFORTS.find(e => e === value) ?? fallback;
}

/** Jev unless explicitly "openai-mini"; the router still uses OpenAI when no Jev key exists. */
function provider(raw: string | undefined): DecisionProvider {
  const value = raw?.trim().toLowerCase();
  return PROVIDERS.find(p => p === value) ?? "jev";
}

export function aiConfig(env: NodeJS.ProcessEnv): AiConfig {
  const jevModel = text(env.AI_JEV_MODEL, DEFAULT_JEV_MODEL);
  const decision = (providerVar: string | undefined, modelVar: string | undefined): DecisionStepConfig => {
    const openaiModel = text(modelVar, DEFAULT_DECISION_MODEL);
    return {
      provider: provider(providerVar),
      openaiModel,
      effort: "low",
      temperature: DECISION_TEMPERATURE,
      maxOutputTokens: outputCeiling("decision", openaiModel),
      jevModel,
    };
  };
  const generateModel = text(env.AI_MODEL_GENERATE, DEFAULT_GENERATE_MODEL);
  const pointsModel = text(env.AI_MODEL_EVENT_POINTS, DEFAULT_EVENT_POINTS_MODEL);
  return {
    eventPoints: {
      model: pointsModel, effort: effort(env.AI_EFFORT_EVENT_POINTS, "low"), temperature: DECISION_TEMPERATURE, maxOutputTokens: outputCeiling("decision", pointsModel),
    },
    generate: {
      provider: "openai",
      model: generateModel,
      effort: effort(env.AI_EFFORT_GENERATE, "low"),
      temperature: GENERATE_TEMPERATURE,
      maxOutputTokens: outputCeiling("generate", generateModel),
    },
    triage: decision(env.AI_DECISION_PROVIDER_TRIAGE, env.AI_MODEL_TRIAGE),
    draftCheck: decision(env.AI_DECISION_PROVIDER_DRAFT_CHECK, env.AI_MODEL_DRAFT_CHECK),
    coverPick: {
      ...decision(env.AI_DECISION_PROVIDER_COVER_PICK, env.AI_MODEL_COVER_PICK),
      maxCandidates: positive(env.AI_COVER_MAX_CANDIDATES, DEFAULT_MAX_CANDIDATES),
      maxOptionsPerCall: positive(env.AI_COVER_MAX_OPTIONS, DEFAULT_MAX_OPTIONS_PER_CALL),
    },
    venuePick: decision(env.AI_DECISION_PROVIDER_VENUE_PICK, env.AI_MODEL_VENUE_PICK),
    // On unless AI_COVER_LIVE_FALLBACK is exactly "false". The per-instance cap stays low: pickEventCoverV1 runs at most 5 instances
    // and Pixabay allows 100 requests a minute per key.
    coverLive: {
      enabled: env.AI_COVER_LIVE_FALLBACK?.trim().toLowerCase() !== "false",
      minScore: bounded(env.AI_COVER_LIVE_MIN_SCORE, DEFAULT_LIVE_COVER_CONFIG.minScore, 1, 30),
      minMatches: bounded(env.AI_COVER_LIVE_MIN_MATCHES, DEFAULT_LIVE_COVER_CONFIG.minMatches, 0, 10),
      maxCandidates: bounded(env.AI_COVER_LIVE_CANDIDATES, DEFAULT_LIVE_COVER_CONFIG.maxCandidates, 1, 12),
      companyDaily: bounded(env.AI_COVER_LIVE_COMPANY_DAILY, DEFAULT_LIVE_COVER_CONFIG.companyDaily, 1, 1000),
      platformDaily: bounded(env.AI_COVER_LIVE_PLATFORM_DAILY, DEFAULT_LIVE_COVER_CONFIG.platformDaily, 1, 5000),
      instancePerMinute: bounded(env.AI_COVER_LIVE_INSTANCE_PER_MINUTE, DEFAULT_LIVE_COVER_CONFIG.instancePerMinute, 1, 20),
    },
    moderation: { model: text(env.AI_MODEL_MODERATION, "omni-moderation-latest") },
    ideas: { model: text(env.AI_MODEL_IDEAS, DEFAULT_DECISION_MODEL), effort: effort(env.AI_EFFORT_IDEAS, "low"), temperature: IDEAS_TEMPERATURE },
    themeSuggest: {
      model: text(env.AI_MODEL_THEME_SUGGEST, DEFAULT_DECISION_MODEL), effort: effort(env.AI_EFFORT_THEME_SUGGEST, "low"), temperature: IDEAS_TEMPERATURE,
    },
  };
}

/** True when a secret value looks real (not missing, blank or a placeholder such as "none"). */
export function secretPresent(value: string | undefined): boolean {
  if (value === undefined) return false;
  const v = value.trim().toLowerCase();
  return v !== "" && v !== "none" && v !== "unset" && v !== "placeholder";
}
