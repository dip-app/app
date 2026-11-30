import { getFirestore } from "firebase-admin/firestore";
import { logger } from "firebase-functions/v2";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { defaultAdminApp } from "../../accounts/transport/resolveMembershipV1";
import { FirestoreAdminStore } from "../../admin/infrastructure/firestoreAdminStore";
import { assignEventPoints, type EventPointsDeps } from "../application/eventPoints";
import { LlmUnavailableError, type LlmPort } from "../application/ports";
import { aiConfig, secretPresent } from "../infrastructure/aiConfig";
import { DemoLlm } from "../infrastructure/demo";
import { FirestoreTagCatalog } from "../infrastructure/firestoreSources";
import { createOpenAiLlm } from "../infrastructure/openaiLlm";
import { providerFromEnv, settingsFromEnv } from "../infrastructure/settings";
import { OPENAI_API_KEY } from "./aiCallables";

let catalog: FirestoreTagCatalog | null = null;

const unavailableLlm: LlmPort = {
  generate: async () => { throw new LlmUnavailableError(null); },
  moderate: async () => { throw new LlmUnavailableError(null); },
};

function secret(param: { value(): string }): string | undefined {
  try {
    const value = param.value();
    return secretPresent(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

/** Production wiring of the points service (also used by gcp/scripts/backfill-event-points.ts with its own key). */
export function eventPointsDeps(openaiKey: string | undefined, env: NodeJS.ProcessEnv = process.env): EventPointsDeps {
  const db = getFirestore(defaultAdminApp());
  catalog ??= new FirestoreTagCatalog(db);
  const config = aiConfig(env);
  const provider = providerFromEnv(env, message => logger.warn("ai.demo_refused", { message }));
  const settings = settingsFromEnv(env, { openai: openaiKey });
  const llm = provider === "demo" ? new DemoLlm() : openaiKey && provider === "openai" ? createOpenAiLlm(openaiKey, config) : unavailableLlm;
  return {
    store: new FirestoreAdminStore(db), llm, catalog, settings, model: config.eventPoints.model, maxOutputTokens: config.eventPoints.maxOutputTokens,
    now: () => new Date(),
    // Ids, numbers, source and outcome only: never the event text.
    log: (event, fields, level = "info") => logger[level](event, fields),
  };
}

/** The event entered the "fallback" state (created, reset to Dipbot, or edited while Dipbot owns the points). */
export function needsDipbot(before: Record<string, unknown> | undefined, after: Record<string, unknown> | undefined): boolean {
  return after?.pointsSource === "fallback" && before?.pointsSource !== "fallback";
}

/**
 * Event written -> Dipbot scores its points when it just entered the "fallback" state. Every other write (RSVP counts,
 * the change log, Dipbot's own answer) is a no-op without reads, so the trigger cannot loop. No retry: a failure keeps
 * the rule value, which is already a sane number.
 */
export const assignEventPointsOnWrite = onDocumentWritten(
  { document: "companies/{companyId}/events/{eventId}", region: "us-central1", secrets: [OPENAI_API_KEY], retry: false, timeoutSeconds: 60, memory: "256MiB", maxInstances: 5 },
  async (event) => {
    if (!needsDipbot(event.data?.before.data(), event.data?.after.data())) return;
    const { companyId, eventId } = event.params;
    try {
      await assignEventPoints(eventPointsDeps(secret(OPENAI_API_KEY)), companyId, eventId);
    } catch (error) {
      logger.error("ai.event_points_failed", { companyId, eventId, error: error instanceof Error ? error.name : "unknown" });
    }
  });
