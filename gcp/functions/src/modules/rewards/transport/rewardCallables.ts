import { logger } from "firebase-functions/v2";
import { HttpsError, onCall, type CallableRequest } from "firebase-functions/v2/https";
import { errorMessageDetails } from "../../i18n";
import { getRewardCodes, RewardsError } from "../application/getRewardCodes";

const GENERIC_INTERNAL_MESSAGE = "Something went wrong. Try again later.";

/** Domain failures become callable errors with `{ reason, fields?, messageKey }` details; internals stay generic. */
export function handleGetRewardCodes(request: Pick<CallableRequest, "auth" | "data">) {
  try {
    return getRewardCodes(request.auth ? { uid: request.auth.uid } : null, request.data);
  } catch (error) {
    if (error instanceof RewardsError) {
      throw new HttpsError(error.code, error.message, {
        reason: error.reason, ...(error.fields.length ? { fields: [...error.fields] } : {}), ...errorMessageDetails(error.message),
      });
    }
    // Never log payloads, tokens or exception messages.
    logger.error("getRewardCodesV1 failed", { uid: request.auth?.uid ?? null, error: error instanceof Error ? error.name : "unknown" });
    throw new HttpsError("internal", GENERIC_INTERNAL_MESSAGE, { messageKey: "errors.generic" });
  }
}

/** getRewardCodesV1 (GetRewardCodesRequest -> GetRewardCodesResponse). Production requires App Check; only the official Functions emulator bypasses it. */
export const getRewardCodesV1 = onCall({
  region: "us-central1", enforceAppCheck: process.env.FUNCTIONS_EMULATOR !== "true", timeoutSeconds: 10, memory: "256MiB", maxInstances: 10,
}, (request) => handleGetRewardCodes(request));
