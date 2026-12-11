import DIPCore
import Foundation

/// Reward codes for fixture members, previews and tests; never a Firebase adapter. The same derivation as
/// getRewardCodesV1 (`DIPRewardCode`), computed on the device. Redemptions live in a `DIPMockRewardRedemptionStore`
/// (by default the app session's shared one), so a redeemed reward stays redeemed while the app runs.
public struct DIPMockRewardCodesRepository: DIPRewardCodesRepository {
    public let uid: String
    private let store: DIPMockRewardRedemptionStore

    public init(uid: String, store: DIPMockRewardRedemptionStore = .shared) {
        self.uid = uid
        self.store = store
    }

    public func codes(rewardIDs: [String]) async throws -> [String: String] {
        var codes: [String: String] = [:]
        for id in rewardIDs { codes[id] = DIPRewardCode.code(rewardID: id, uid: uid) }
        return codes
    }

    public func redeem(rewardID: String) async throws -> DIPRewardRedemption {
        await store.redeem(rewardID: rewardID, uid: uid)
    }

    public func redemptions() async throws -> [String: DIPRewardRedemption] {
        await store.redemptions(uid: uid)
    }
}

/// In-memory redemptions by member and reward, kept for the app session (redeemRewardV1's idempotent record, on the
/// device). Nothing is written to disk: a relaunch starts unredeemed.
public actor DIPMockRewardRedemptionStore {
    public static let shared = DIPMockRewardRedemptionStore()

    private var records: [String: [String: DIPRewardRedemption]] = [:]

    public init() {}

    /// The first call saves the redemption; later calls answer it unchanged.
    public func redeem(rewardID: String, uid: String, at date: Date = Date()) -> DIPRewardRedemption {
        if let existing = records[uid]?[rewardID] { return existing }
        let redemption = DIPRewardRedemption(rewardID: rewardID, code: DIPRewardCode.code(rewardID: rewardID, uid: uid), redeemedAt: date)
        records[uid, default: [:]][rewardID] = redemption
        return redemption
    }

    public func redemptions(uid: String) -> [String: DIPRewardRedemption] { records[uid] ?? [:] }
}
