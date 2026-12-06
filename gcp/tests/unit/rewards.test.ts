import { strict as assert } from "node:assert";
import { describe, test } from "node:test";
import { getRewardCodes, parseGetRewardCodesRequest, RewardsError } from "../../functions/src/modules/rewards/application/getRewardCodes";
import { KNOWN_REWARD_IDS, REWARD_CODE_PATTERN, rewardCode } from "../../functions/src/modules/rewards/domain/rewardCode";
import { handleGetRewardCodes } from "../../functions/src/modules/rewards/transport/rewardCallables";

// getRewardCodesV1: deterministic placeholder reward codes. The iOS app computes the same value
// (ui/Packages/DIPCore/Tests/DIPCoreTests/RewardCodeTests.swift holds the same test vector).

/** HttpsError comes from the functions workspace; match it structurally. */
function isHttpsError(error: unknown): error is { code: string; message: string; details: Record<string, unknown> } {
  return error instanceof Error && error.constructor.name === "HttpsError";
}

describe("rewardCode", () => {
  test("matches the shared test vector", () => {
    assert.equal(rewardCode("challenge-strava", "test-user-1"), "QG88C-0TP7S");
  });

  test("is deterministic and formatted XXXXX-XXXXX without ambiguous letters", () => {
    for (const uid of ["u1", "test-user-1", "a".repeat(128), "ñandú"]) {
      for (const id of ["challenge-strava", "strava", "nike"]) {
        const code = rewardCode(id, uid);
        assert.equal(code, rewardCode(id, uid));
        assert.match(code, REWARD_CODE_PATTERN);
        assert.doesNotMatch(code, /[ILOU]/);
      }
    }
  });

  test("differs between members and between rewards", () => {
    assert.notEqual(rewardCode("challenge-strava", "test-user-1"), rewardCode("challenge-strava", "test-user-2"));
    assert.notEqual(rewardCode("challenge-strava", "test-user-1"), rewardCode("strava", "test-user-1"));
    const codes = new Set(Array.from({ length: 500 }, (_, i) => rewardCode("strava", `user-${i}`)));
    assert.equal(codes.size, 500);
  });
});

describe("getRewardCodesV1 request", () => {
  test("defaults to the known mock rewards", () => {
    assert.deepEqual(parseGetRewardCodesRequest({ contractVersion: 1 }), [...KNOWN_REWARD_IDS]);
    assert.ok(KNOWN_REWARD_IDS.includes("challenge-strava") && KNOWN_REWARD_IDS.includes("strava"));
  });

  test("accepts up to 20 short ids and collapses duplicates", () => {
    assert.deepEqual(parseGetRewardCodesRequest({ contractVersion: 1, rewardIds: ["strava", "strava", "nike"] }), ["strava", "nike"]);
    assert.equal(parseGetRewardCodesRequest({ contractVersion: 1, rewardIds: Array.from({ length: 20 }, (_, i) => `r-${i}`) }).length, 20);
    assert.deepEqual(parseGetRewardCodesRequest({ contractVersion: 1, rewardIds: [] }), []);
  });

  test("rejects bad ids, too many ids, other fields, a wrong version and non-objects", () => {
    const fails = (data: unknown, fields?: string[]) => assert.throws(() => parseGetRewardCodesRequest(data), (e: unknown) => {
      assert.ok(e instanceof RewardsError);
      assert.equal(e.reason, "VALIDATION_FAILED");
      if (fields) assert.deepEqual([...e.fields], fields);
      return true;
    });
    for (const id of ["", "Strava", "a b", "a/b", "x".repeat(41), 1, null]) fails({ contractVersion: 1, rewardIds: [id] }, ["rewardIds"]);
    fails({ contractVersion: 1, rewardIds: Array.from({ length: 21 }, (_, i) => `r-${i}`) }, ["rewardIds"]);
    fails({ contractVersion: 1, rewardIds: "strava" }, ["rewardIds"]);
    fails({ contractVersion: 1, uid: "someone-else" }, ["uid"]);
    fails({ contractVersion: 2 }, ["contractVersion"]);
    for (const data of [null, undefined, "x", ["strava"]]) fails(data);
  });
});

describe("getRewardCodesV1 command", () => {
  test("requires a signed-in caller", () => {
    assert.throws(() => getRewardCodes(null, { contractVersion: 1 }), (e: unknown) => e instanceof RewardsError && e.reason === "UNAUTHENTICATED");
  });

  test("returns the caller's own code for each reward", () => {
    assert.deepEqual(getRewardCodes({ uid: "test-user-1" }, { contractVersion: 1, rewardIds: ["challenge-strava"] }),
      { contractVersion: 1, rewards: [{ id: "challenge-strava", code: "QG88C-0TP7S" }] });
    const all = getRewardCodes({ uid: "test-user-1" }, { contractVersion: 1 });
    assert.deepEqual(all.rewards.map((r) => r.id), [...KNOWN_REWARD_IDS]);
  });

  test("transport maps failures to callable errors with a message key", () => {
    assert.throws(() => handleGetRewardCodes({ auth: undefined, data: { contractVersion: 1 } }), (e: unknown) => {
      assert.ok(isHttpsError(e));
      assert.equal(e.code, "unauthenticated");
      assert.equal(e.details.reason, "UNAUTHENTICATED");
      assert.equal(e.details.messageKey, "errors.unauthenticated.again");
      return true;
    });
    assert.throws(() => handleGetRewardCodes({ auth: { uid: "u1", token: {} as never, rawToken: "" }, data: { contractVersion: 1, rewardIds: ["BAD"] } }), (e: unknown) => {
      assert.ok(isHttpsError(e));
      assert.equal(e.code, "invalid-argument");
      assert.deepEqual(e.details.fields, ["rewardIds"]);
      assert.equal(e.details.messageKey, "errors.validationFailed");
      return true;
    });
    const ok = handleGetRewardCodes({ auth: { uid: "test-user-1", token: {} as never, rawToken: "" }, data: { contractVersion: 1, rewardIds: ["challenge-strava"] } });
    assert.equal(ok.rewards[0]!.code, "QG88C-0TP7S");
  });
});
