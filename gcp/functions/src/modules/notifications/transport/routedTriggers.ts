import { getFirestore } from "firebase-admin/firestore";
import { logger } from "firebase-functions/v2";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { defaultAdminApp } from "../../accounts/transport/resolveMembershipV1";
import { runChallengeEndingPushes } from "../application/challengeEnding";
import { runWeeklyThemePushes } from "../application/newTriggers";
import { deliverNotification } from "../application/router";
import { CHALLENGE_ENDING_SCHEDULE, CHALLENGE_ENDING_TIME_ZONE } from "../domain/challengeEnding";
import { FirestoreThemes } from "../infrastructure/firestoreThemes";
import { deliveryLog, routerDependencies } from "./routerDeps";

/**
 * Monday 09:00 America/New_York: pushes the weekly theme that started within the last 24 hours to every active
 * member of its company. Decision (push-triggers owner question 3 is open): there is no per-company time zone
 * yet, so one fixed zone is used; replace it with the company zone once that field exists. Always uses the
 * router; receipts make a retry or a second run idempotent.
 */
export const sendWeeklyThemePushes = onSchedule(
  {
    schedule: "every monday 09:00", timeZone: "America/New_York", region: "us-central1", retryCount: 1,
    timeoutSeconds: 540, memory: "512MiB", maxInstances: 1,
  },
  async () => {
    const app = defaultAdminApp();
    const themes = new FirestoreThemes(getFirestore(app));
    const stats = await runWeeklyThemePushes({
      themes, members: themes, now: () => new Date(),
      deliver: (request) => deliverNotification(routerDependencies(app), request),
    });
    logger.info("weekly theme pushes", stats);
  });

/**
 * Daily 10:00 America/New_York: "Challenge ends tomorrow" to every active member of the company who has not submitted
 * to a weekly challenge whose last day is tomorrow (New York calendar). Always uses the router (category `challenges`,
 * shared cap, locale); the per-challenge, per-user receipt makes a retry or a second run a no-op. A failing recipient or
 * challenge never stops the others; any failure is surfaced to the scheduler (one retry) after the run.
 */
export const sendChallengeEndingPushes = onSchedule(
  {
    schedule: CHALLENGE_ENDING_SCHEDULE, timeZone: CHALLENGE_ENDING_TIME_ZONE, region: "us-central1", retryCount: 1,
    timeoutSeconds: 540, memory: "512MiB", maxInstances: 1,
  },
  async () => {
    const app = defaultAdminApp();
    const themes = new FirestoreThemes(getFirestore(app));
    // One dependency set per run: its preference cache is per uid, and receipts are read per recipient.
    const router = routerDependencies(app);
    const stats = await runChallengeEndingPushes({
      challenges: themes, members: themes, submissions: themes, now: () => new Date(), logger: deliveryLog,
      deliver: (request) => deliverNotification(router, request),
      isDone: (receiptKey) => router.receipts.isDone(receiptKey),
    });
    logger.info("challenge ending pushes", stats);
    if (stats.failed > 0) throw new Error("CHALLENGE_ENDING_FAILED");
  });
