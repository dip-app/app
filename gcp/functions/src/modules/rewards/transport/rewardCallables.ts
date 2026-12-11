import { getFirestore } from "firebase-admin/firestore";
import { logger } from "firebase-functions/v2";
import { HttpsError, onCall, type CallableRequest } from "firebase-functions/v2/https";
import { defaultAdminApp } from "../../accounts/transport/resolveMembershipV1";
import { errorMessageDetails } from "../../i18n";
import { getRewardCodes, RewardsError } from "../application/getRewardCodes";
import { redeemReward, type RedeemRewardDeps } from "../application/redeemReward";
import { FirestoreRedemptionStore } from "../infrastructure/firestoreRedemptionStore";

const GENERIC_INTERNAL_MESSAGE = "Something went wrong. Try again later.";

/** Domain failures become callable errors with `{ reason, fields?, messageKey }` details; internals stay generic. */
function toHttpsError(name: string, request: Pick<CallableRequest, "auth">, error: unknown): HttpsError {
  if (error instanceof RewardsError && error.code !== "internal") {
    return new HttpsError(error.code, error.message, {
      reason: error.reason, ...(error.fields.length ? { fields: [...error.fields] } : {}), ...errorMessageDetails(error.message),
    });
  }
  // Never log payloads, codes, tokens or exception messages.
  logger.error(`${name} failed`, { uid: request.auth?.uid ?? null, error: error instanceof Error ? error.name : "unknown" });
  return new HttpsError("internal", GENERIC_INTERNAL_MESSAGE, { messageKey: "errors.generic" });
}

export function handleGetRewardCodes(request: Pick<CallableRequest, "auth" | "data">) {
  try {
    return getRewardCodes(request.auth ? { uid: request.auth.uid } : null, request.data);
  } catch (error) {
    throw toHttpsError("getRewardCodesV1", request, error);
  }
}

export async function handleRedeemReward(deps: RedeemRewardDeps, request: Pick<CallableRequest, "auth" | "data">) {
  try {
    return await redeemReward(deps, request.auth ? { uid: request.auth.uid } : null, request.data);
  } catch (error) {
    throw toHttpsError("redeemRewardV1", request, error);
  }
}

const CALLABLE_OPTIONS = {
  region: "us-central1", enforceAppCheck: process.env.FUNCTIONS_EMULATOR !== "true", timeoutSeconds: 10, memory: "256MiB", maxInstances: 10,
} as const;

/** getRewardCodesV1 (GetRewardCodesRequest -> GetRewardCodesResponse). Production requires App Check; only the official Functions emulator bypasses it. */
export const getRewardCodesV1 = onCall(CALLABLE_OPTIONS, (request) => handleGetRewardCodes(request));

/** redeemRewardV1 (RedeemRewardRequest -> RedeemRewardResponse). Same App Check policy as getRewardCodesV1. */
export const redeemRewardV1 = onCall(CALLABLE_OPTIONS, (request) =>
  handleRedeemReward({ store: new FirestoreRedemptionStore(getFirestore(defaultAdminApp())), now: () => new Date() }, request));
