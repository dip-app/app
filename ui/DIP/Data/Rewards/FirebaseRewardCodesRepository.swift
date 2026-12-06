import DIPCore
import Foundation
@preconcurrency import FirebaseFunctions

/// getRewardCodesV1 over the configured us-central1 Functions instance (the one the other callables use).
final class FirebaseRewardCodesRepository: DIPRewardCodesRepository, @unchecked Sendable {
    enum Failure: Error { case malformedResponse }

    private let functions: Functions

    init(functions: Functions) { self.functions = functions }

    func codes(rewardIDs: [String]) async throws -> [String: String] {
        let request: [String: Any] = ["contractVersion": 1, "rewardIds": rewardIDs]
        let result = try await functions.httpsCallable("getRewardCodesV1").call(request)
        guard let data = result.data as? [String: Any], let rows = data["rewards"] as? [[String: Any]] else { throw Failure.malformedResponse }
        var codes: [String: String] = [:]
        for row in rows {
            if let id = row["id"] as? String, let code = row["code"] as? String, DIPRewardCode.isWellFormed(code) { codes[id] = code }
        }
        return codes
    }
}
