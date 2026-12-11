import CryptoKit
import Foundation

// Placeholder reward codes: the pure derivation and the repository protocol the UI depends on. The Firebase adapter
// (getRewardCodesV1) lives in the app's Data layer and the on-device fixture in DIPMockData; nothing here knows about
// Firebase.

/// A member's placeholder code for a mock reward. The code is derived, not stored: SHA-256 of
/// `"\(namespace):\(rewardID):\(uid)"`, the first 50 bits written in Crockford base32 (no I, L, O or U) and grouped as
/// XXXXX-XXXXX. getRewardCodesV1 computes the identical value on the server
/// (gcp/functions/src/modules/rewards/domain/rewardCode.ts), so both must change together.
public enum DIPRewardCode {
    public static let namespace = "dip.reward-code.v1"
    private static let alphabet = Array("0123456789ABCDEFGHJKMNPQRSTVWXYZ")

    public static func code(rewardID: String, uid: String) -> String {
        let digest = Array(SHA256.hash(data: Data("\(namespace):\(rewardID):\(uid)".utf8)))
        var out = ""
        for index in 0..<10 {
            let bit = index * 5
            let byte = bit >> 3
            let word = (Int(digest[byte]) << 8) | Int(digest[byte + 1])
            out.append(alphabet[(word >> (11 - (bit & 7))) & 31])
            if index == 4 { out.append("-") }
        }
        return out
    }

    /// `XXXXX-XXXXX` of digits and uppercase letters (what the server sends).
    public static func isWellFormed(_ code: String) -> Bool {
        let characters = Array(code)
        guard characters.count == 11 else { return false }
        return characters.enumerated().allSatisfy { index, character in
            index == 5 ? character == "-" : (character.isASCII && (character.isNumber || character.isUppercase))
        }
    }

    /// The server's code for the member when the call succeeds; otherwise (offline, not deployed, fixture members)
    /// the same value computed locally.
    public static func resolve(rewardID: String, uid: String, repository: (any DIPRewardCodesRepository)?) async -> String {
        if let repository, let codes = try? await repository.codes(rewardIDs: [rewardID]), let code = codes[rewardID] {
            return code
        }
        return code(rewardID: rewardID, uid: uid)
    }
}

/// A mock reward the member has redeemed: saved once per member and reward (users/{uid}/rewardRedemptions/{rewardId}),
/// so redeeming again answers the same record.
public struct DIPRewardRedemption: Equatable, Hashable, Sendable {
    public let rewardID: String
    public let code: String
    public let redeemedAt: Date

    public init(rewardID: String, code: String, redeemedAt: Date) {
        self.rewardID = rewardID
        self.code = code
        self.redeemedAt = redeemedAt
    }
}

/// Placeholder reward codes and their redemptions for the signed-in member (getRewardCodesV1, redeemRewardV1). The
/// server derives the member from Auth.
public protocol DIPRewardCodesRepository: Sendable {
    /// Codes by reward id; ids the server did not answer are left out.
    func codes(rewardIDs: [String]) async throws -> [String: String]
    /// Redeems the reward for the member, or answers the earlier redemption unchanged (idempotent).
    func redeem(rewardID: String) async throws -> DIPRewardRedemption
    /// The member's redemptions by reward id.
    func redemptions() async throws -> [String: DIPRewardRedemption]
}
