import { strict as assert } from "node:assert";
import { describe, test } from "node:test";
import { getRewardCodes, parseGetRewardCodesRequest, RewardsError } from "../../functions/src/modules/rewards/application/getRewardCodes";
import { KNOWN_REWARD_IDS, REWARD_CODE_PATTERN, rewardCode } from "../../functions/src/modules/rewards/domain/rewardCode";
import { parseRedeemRewardRequest, redeemReward, type RedemptionStore, type RedemptionTransaction, type StoredRedemption } from "../../functions/src/modules/rewards/application/redeemReward";
import { handleGetRewardCodes, handleRedeemReward } from "../../functions/src/modules/rewards/transport/rewardCallables";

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

/**
 * In-memory stand-in for users/{uid}/rewardRedemptions/{rewardId}. Transactions are serialized (like Firestore's
 * optimistic retries settle to one committed winner), and createRedemption fails on an existing document.
 */
class FakeRedemptionStore implements RedemptionStore {
  readonly docs = new Map<string, Record<string, unknown>>();
  writes = 0;
  private queue: Promise<unknown> = Promise.resolve();

  runTransaction<T>(work: (tx: RedemptionTransaction) => Promise<T>): Promise<T> {
    const run = async () => {
      const pending = new Map<string, Record<string, unknown>>();
      const tx: RedemptionTransaction = {
        getRedemption: async (uid, rewardId) => {
          await new Promise((resolve) => setImmediate(resolve));
          const doc = this.docs.get(`${uid}/${rewardId}`);
          return doc ? { ...doc } : null;
        },
        createRedemption: (uid: string, redemption: StoredRedemption) => {
          const key = `${uid}/${redemption.rewardId}`;
          if (this.docs.has(key) || pending.has(key)) throw new Error("ALREADY_EXISTS");
          pending.set(key, { rewardId: redemption.rewardId, code: redemption.code, redeemedAt: { toDate: () => new Date(redemption.redeemedAt) } });
        },
      };
      const result = await work(tx);
      for (const [key, value] of pending) { this.docs.set(key, value); this.writes += 1; }
      return result;
    };
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => undefined);
    return next;
  }
}

const NOW = new Date("2026-12-11T10:00:00.000Z");
const deps = (store = new FakeRedemptionStore(), now = () => NOW) => ({ store, now });
const member = { uid: "test-user-1" };

describe("redeemRewardV1 request", () => {
  test("accepts exactly a known reward id", () => {
    for (const id of KNOWN_REWARD_IDS) assert.equal(parseRedeemRewardRequest({ contractVersion: 1, rewardId: id }), id);
  });

  test("rejects other fields, a wrong version, bad or unknown ids and non-objects", () => {
    const fails = (data: unknown, fields: string[]) => assert.throws(() => parseRedeemRewardRequest(data), (e: unknown) => {
      assert.ok(e instanceof RewardsError);
      assert.equal(e.code, "invalid-argument");
      assert.equal(e.reason, "VALIDATION_FAILED");
      assert.deepEqual([...e.fields], fields);
      return true;
    });
    fails({ contractVersion: 1, rewardId: "strava", uid: "someone-else" }, ["uid"]);
    fails({ contractVersion: 1, rewardId: "strava", code: "AAAAA-AAAAA", extra: 1 }, ["code", "extra"]);
    fails({ contractVersion: 2, rewardId: "strava" }, ["contractVersion"]);
    fails({ rewardId: "strava" }, ["contractVersion"]);
    fails({ contractVersion: 1 }, ["rewardId"]);
    for (const id of ["", "Strava", "a b", "a/b", "x".repeat(41), 1, null, ["strava"]]) fails({ contractVersion: 1, rewardId: id }, ["rewardId"]);
    fails({ contractVersion: 1, rewardId: "nike" }, ["rewardId"]);
    for (const data of [null, undefined, "x", ["strava"]]) fails(data, []);
  });
});

describe("redeemRewardV1 command", () => {
  test("requires a signed-in caller and writes nothing", async () => {
    const store = new FakeRedemptionStore();
    await assert.rejects(redeemReward(deps(store), null, { contractVersion: 1, rewardId: "strava" }),
      (e: unknown) => e instanceof RewardsError && e.code === "unauthenticated" && e.reason === "UNAUTHENTICATED");
    assert.equal(store.docs.size, 0);
  });

  test("an unknown reward is invalid-argument and writes nothing", async () => {
    const store = new FakeRedemptionStore();
    await assert.rejects(redeemReward(deps(store), member, { contractVersion: 1, rewardId: "nike" }),
      (e: unknown) => e instanceof RewardsError && e.code === "invalid-argument" && e.fields.includes("rewardId"));
    assert.equal(store.docs.size, 0);
  });

  test("the first redeem stores the member's code and server time", async () => {
    const store = new FakeRedemptionStore();
    const result = await redeemReward(deps(store), member, { contractVersion: 1, rewardId: "challenge-strava" });
    assert.deepEqual(result, {
      contractVersion: 1, alreadyRedeemed: false,
      redemption: { rewardId: "challenge-strava", code: "QG88C-0TP7S", redeemedAt: "2026-12-11T10:00:00.000Z" },
    });
    const stored = store.docs.get("test-user-1/challenge-strava");
    assert.ok(stored);
    assert.equal(stored.code, rewardCode("challenge-strava", "test-user-1"));
    assert.equal(stored.rewardId, "challenge-strava");
  });

  test("a second redeem returns the same record with alreadyRedeemed true and writes nothing", async () => {
    const store = new FakeRedemptionStore();
    const first = await redeemReward(deps(store), member, { contractVersion: 1, rewardId: "strava" });
    const later = new Date("2026-12-12T08:00:00.000Z");
    const second = await redeemReward(deps(store, () => later), member, { contractVersion: 1, rewardId: "strava" });
    assert.equal(second.alreadyRedeemed, true);
    assert.deepEqual(second.redemption, first.redemption);
    assert.equal(store.writes, 1);
  });

  test("redemptions are per member and per reward", async () => {
    const store = new FakeRedemptionStore();
    const a = await redeemReward(deps(store), { uid: "test-user-1" }, { contractVersion: 1, rewardId: "strava" });
    const b = await redeemReward(deps(store), { uid: "test-user-2" }, { contractVersion: 1, rewardId: "strava" });
    const c = await redeemReward(deps(store), { uid: "test-user-1" }, { contractVersion: 1, rewardId: "challenge-strava" });
    assert.ok(!a.alreadyRedeemed && !b.alreadyRedeemed && !c.alreadyRedeemed);
    assert.notEqual(a.redemption.code, b.redemption.code);
    assert.notEqual(a.redemption.code, c.redemption.code);
    assert.equal(store.docs.size, 3);
  });

  test("concurrent redeems create one record and agree on it", async () => {
    const store = new FakeRedemptionStore();
    const results = await Promise.all(Array.from({ length: 5 }, () => redeemReward(deps(store), member, { contractVersion: 1, rewardId: "strava" })));
    assert.equal(store.writes, 1);
    assert.equal(results.filter((r) => !r.alreadyRedeemed).length, 1);
    for (const r of results) assert.deepEqual(r.redemption, results[0]!.redemption);
  });

  test("a malformed stored record is an internal error, not a new code", async () => {
    const store = new FakeRedemptionStore();
    store.docs.set("test-user-1/strava", { rewardId: "strava", code: "bad", redeemedAt: "yesterday" });
    await assert.rejects(redeemReward(deps(store), member, { contractVersion: 1, rewardId: "strava" }),
      (e: unknown) => e instanceof RewardsError && e.code === "internal");
    assert.equal(store.writes, 0);
  });

  test("transport maps failures to callable errors with a message key", async () => {
    const auth = { uid: "test-user-1", token: {} as never, rawToken: "" };
    await assert.rejects(handleRedeemReward(deps(), { auth: undefined, data: { contractVersion: 1, rewardId: "strava" } }), (e: unknown) => {
      assert.ok(isHttpsError(e));
      assert.equal(e.code, "unauthenticated");
      assert.equal(e.details.reason, "UNAUTHENTICATED");
      assert.equal(e.details.messageKey, "errors.unauthenticated.again");
      return true;
    });
    await assert.rejects(handleRedeemReward(deps(), { auth, data: { contractVersion: 1, rewardId: "nike" } }), (e: unknown) => {
      assert.ok(isHttpsError(e));
      assert.equal(e.code, "invalid-argument");
      assert.equal(e.details.reason, "VALIDATION_FAILED");
      assert.deepEqual(e.details.fields, ["rewardId"]);
      assert.equal(e.details.messageKey, "errors.validationFailed");
      return true;
    });
    const failing: RedemptionStore = { runTransaction: async () => { throw new Error("boom"); } };
    await assert.rejects(handleRedeemReward({ store: failing, now: () => NOW }, { auth, data: { contractVersion: 1, rewardId: "strava" } }), (e: unknown) => {
      assert.ok(isHttpsError(e));
      assert.equal(e.code, "internal");
      assert.equal(e.details.messageKey, "errors.generic");
      assert.equal(e.details.reason, undefined);
      return true;
    });
    const ok = await handleRedeemReward(deps(), { auth, data: { contractVersion: 1, rewardId: "challenge-strava" } });
    assert.equal(ok.redemption.code, "QG88C-0TP7S");
    assert.equal(ok.alreadyRedeemed, false);
  });
});
