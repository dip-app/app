import { createHash } from "node:crypto";

/**
 * Placeholder reward codes (Rewards tab, mock rewards). A member's code for a reward is derived, not stored: SHA-256 of
 * `${REWARD_CODE_NAMESPACE}:${rewardId}:${uid}`, the first 50 bits written in Crockford base32 (no I, L, O or U) and
 * grouped as XXXXX-XXXXX. The same member always gets the same code for the same reward; the iOS app computes the
 * identical value offline (ui/Packages/DIPCore/Sources/DIPCore/DIPRewardCodes.swift), so both must change together.
 *
 * The namespace is not a secret: these are display placeholders until a partner issues real codes.
 */
export const REWARD_CODE_NAMESPACE = "dip.reward-code.v1";

/** Crockford base32: digits and uppercase letters without I, L, O and U. */
export const REWARD_CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export const REWARD_CODE_PATTERN = /^[0-9A-Z]{5}-[0-9A-Z]{5}$/;

/** Reward ids the mock Rewards tab shows; the default when a request names none. */
export const KNOWN_REWARD_IDS: readonly string[] = ["challenge-strava", "strava"];

export const REWARD_ID_PATTERN = /^[a-z0-9-]{1,40}$/;
export const MAX_REWARD_IDS = 20;

export function rewardCode(rewardId: string, uid: string): string {
  const digest = createHash("sha256").update(`${REWARD_CODE_NAMESPACE}:${rewardId}:${uid}`, "utf8").digest();
  let out = "";
  for (let index = 0; index < 10; index += 1) {
    const bit = index * 5;
    const byte = bit >> 3;
    const word = (digest[byte]! << 8) | digest[byte + 1]!;
    out += REWARD_CODE_ALPHABET[(word >> (11 - (bit & 7))) & 31];
    if (index === 4) out += "-";
  }
  return out;
}
