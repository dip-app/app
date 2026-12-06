import DIPCore
import Foundation

/// Reward codes for fixture members, previews and tests; never a Firebase adapter. The same derivation as
/// getRewardCodesV1 (`DIPRewardCode`), computed on the device.
public struct DIPMockRewardCodesRepository: DIPRewardCodesRepository {
    public let uid: String

    public init(uid: String) { self.uid = uid }

    public func codes(rewardIDs: [String]) async throws -> [String: String] {
        var codes: [String: String] = [:]
        for id in rewardIDs { codes[id] = DIPRewardCode.code(rewardID: id, uid: uid) }
        return codes
    }
}
