import type { GetRewardCodesResponse } from "../../../generated/models";
import { KNOWN_REWARD_IDS, MAX_REWARD_IDS, REWARD_ID_PATTERN, rewardCode } from "../domain/rewardCode";

/**
 * getRewardCodesV1: the signed-in member's placeholder code for each requested reward (default: every mock reward).
 * Nothing is read or written; the code is derived from the reward id and the caller's uid (from Auth only), so the
 * same member sees the same code on every device and call.
 */

export interface RewardsCaller { uid: string }

export type RewardsErrorCode = "unauthenticated" | "invalid-argument" | "internal";
export type RewardsErrorReason = "UNAUTHENTICATED" | "VALIDATION_FAILED" | "INTERNAL";

export class RewardsError extends Error {
  constructor(readonly code: RewardsErrorCode, readonly reason: RewardsErrorReason, message: string, readonly fields: readonly string[] = []) {
    super(message);
    this.name = "RewardsError";
  }
}

function invalid(fields: string[]): RewardsError {
  return new RewardsError("invalid-argument", "VALIDATION_FAILED", "Invalid request.", fields);
}

/** `{ contractVersion: 1, rewardIds?: string[] }`: up to 20 ids of 1 to 40 `[a-z0-9-]` characters; duplicates collapse. */
export function parseGetRewardCodesRequest(data: unknown): string[] {
  if (typeof data !== "object" || data === null || Array.isArray(data)) throw invalid([]);
  const record = data as Record<string, unknown>;
  const unknownKeys = Object.keys(record).filter((key) => key !== "contractVersion" && key !== "rewardIds").sort();
  if (unknownKeys.length > 0) throw invalid(unknownKeys);
  if (record.contractVersion !== 1) throw invalid(["contractVersion"]);
  if (record.rewardIds === undefined) return [...KNOWN_REWARD_IDS];
  const ids = record.rewardIds;
  if (!Array.isArray(ids) || ids.length > MAX_REWARD_IDS || !ids.every((id) => typeof id === "string" && REWARD_ID_PATTERN.test(id))) {
    throw invalid(["rewardIds"]);
  }
  return [...new Set(ids as string[])];
}

export function getRewardCodes(caller: RewardsCaller | null, data: unknown): GetRewardCodesResponse {
  if (!caller) throw new RewardsError("unauthenticated", "UNAUTHENTICATED", "Sign in again.");
  const ids = parseGetRewardCodesRequest(data);
  return { contractVersion: 1, rewards: ids.map((id) => ({ id, code: rewardCode(id, caller.uid) })) };
}
