import CryptoKit
import Foundation

/// A member's placeholder code for a mock reward. The code is derived, not stored: SHA-256 of
/// `"\(namespace):\(rewardID):\(uid)"`, the first 50 bits written in Crockford base32 (no I, L, O or U) and grouped as
/// XXXXX-XXXXX. getRewardCodesV1 computes the identical value on the server
/// (gcp/functions/src/modules/rewards/domain/rewardCode.ts), so both must change together.
enum DIPRewardCode {
    static let namespace = "dip.reward-code.v1"
    private static let alphabet = Array("0123456789ABCDEFGHJKMNPQRSTVWXYZ")

    static func code(rewardID: String, uid: String) -> String {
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
    static func isWellFormed(_ code: String) -> Bool {
        let characters = Array(code)
        guard characters.count == 11 else { return false }
        return characters.enumerated().allSatisfy { index, character in
            index == 5 ? character == "-" : (character.isASCII && (character.isNumber || character.isUppercase))
        }
    }

    /// The server's code for the member when the call succeeds; otherwise (offline, not deployed, fixture members)
    /// the same value computed locally.
    static func resolve(rewardID: String, uid: String, repository: (any DIPRewardCodesRepository)?) async -> String {
        if let repository, let codes = try? await repository.codes(rewardIDs: [rewardID]), let code = codes[rewardID] {
            return code
        }
        return code(rewardID: rewardID, uid: uid)
    }
}

/// Placeholder reward codes for the signed-in member (getRewardCodesV1). The server derives the member from Auth.
protocol DIPRewardCodesRepository: Sendable {
    /// Codes by reward id; ids the server did not answer are left out.
    func codes(rewardIDs: [String]) async throws -> [String: String]
}

/// Fixture members, previews and tests: the same derivation, computed on the device.
struct DIPLocalRewardCodesRepository: DIPRewardCodesRepository {
    let uid: String

    func codes(rewardIDs: [String]) async throws -> [String: String] {
        var codes: [String: String] = [:]
        for id in rewardIDs { codes[id] = DIPRewardCode.code(rewardID: id, uid: uid) }
        return codes
    }
}
