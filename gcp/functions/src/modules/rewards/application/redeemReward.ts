import type { RedeemRewardResponse } from "../../../generated/models";
import { KNOWN_REWARD_IDS, REWARD_CODE_PATTERN, REWARD_ID_PATTERN, rewardCode } from "../domain/rewardCode";
import { RewardsError, type RewardsCaller } from "./getRewardCodes";

/**
 * redeemRewardV1: the signed-in member redeems one mock reward. The redemption is stored once per member and reward at
 * `users/{uid}/rewardRedemptions/{rewardId}` (server-written only) with the member's placeholder code, so the reward
 * shows as redeemed afterwards on every device. Redeeming again returns the stored record with `alreadyRedeemed: true`.
 * The uid comes from Auth only.
 */

export interface StoredRedemption { rewardId: string; code: string; redeemedAt: Date }

/** Operations inside one Firestore transaction; all reads happen before writes. */
export interface RedemptionTransaction {
  /** `users/{uid}/rewardRedemptions/{rewardId}`, or null when missing. Fields are returned as stored (unchecked). */
  getRedemption(uid: string, rewardId: string): Promise<{ rewardId?: unknown; code?: unknown; redeemedAt?: unknown } | null>;
  /** Creates the redemption document; must fail if it already exists. */
  createRedemption(uid: string, redemption: StoredRedemption): void;
}

export interface RedemptionStore {
  runTransaction<T>(work: (tx: RedemptionTransaction) => Promise<T>): Promise<T>;
}

export interface RedeemRewardDeps {
  store: RedemptionStore;
  /** Server time; the adapter stores it as a Firestore Timestamp. */
  now: () => Date;
}

function invalid(fields: string[]): RewardsError {
  return new RewardsError("invalid-argument", "VALIDATION_FAILED", "Invalid request.", fields);
}

/** Exactly `{ contractVersion: 1, rewardId }` with a known mock reward id; anything else is VALIDATION_FAILED. */
export function parseRedeemRewardRequest(data: unknown): string {
  if (typeof data !== "object" || data === null || Array.isArray(data)) throw invalid([]);
  const record = data as Record<string, unknown>;
  const unknownKeys = Object.keys(record).filter((key) => key !== "contractVersion" && key !== "rewardId").sort();
  if (unknownKeys.length > 0) throw invalid(unknownKeys);
  if (record.contractVersion !== 1) throw invalid(["contractVersion"]);
  const rewardId = record.rewardId;
  if (typeof rewardId !== "string" || !REWARD_ID_PATTERN.test(rewardId) || !KNOWN_REWARD_IDS.includes(rewardId)) {
    throw invalid(["rewardId"]);
  }
  return rewardId;
}

function toDate(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === "object" && value !== null && typeof (value as { toDate?: unknown }).toDate === "function") {
    const date = (value as { toDate(): unknown }).toDate();
    return date instanceof Date && !Number.isNaN(date.getTime()) ? date : null;
  }
  return null;
}

function response(redemption: StoredRedemption, alreadyRedeemed: boolean): RedeemRewardResponse {
  return {
    contractVersion: 1,
    redemption: { rewardId: redemption.rewardId, code: redemption.code, redeemedAt: redemption.redeemedAt.toISOString() },
    alreadyRedeemed,
  };
}

/** Idempotent: the transaction reads the member's redemption and creates it only when missing. */
export async function redeemReward(deps: RedeemRewardDeps, caller: RewardsCaller | null, data: unknown): Promise<RedeemRewardResponse> {
  if (!caller) throw new RewardsError("unauthenticated", "UNAUTHENTICATED", "Sign in again.");
  const rewardId = parseRedeemRewardRequest(data);
  return deps.store.runTransaction(async (tx) => {
    const existing = await tx.getRedemption(caller.uid, rewardId);
    if (existing) {
      const redeemedAt = toDate(existing.redeemedAt);
      const code = existing.code;
      // A malformed stored record is a server fault, never repaired silently.
      if (typeof code !== "string" || !REWARD_CODE_PATTERN.test(code) || !redeemedAt) {
        throw new RewardsError("internal", "INTERNAL", "Stored redemption is malformed.");
      }
      return response({ rewardId, code, redeemedAt }, true);
    }
    const created: StoredRedemption = { rewardId, code: rewardCode(rewardId, caller.uid), redeemedAt: deps.now() };
    tx.createRedemption(caller.uid, created);
    return response(created, false);
  });
}
