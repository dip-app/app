import DIPCore
import Foundation
@preconcurrency import FirebaseAuth
@preconcurrency import FirebaseFirestore
@preconcurrency import FirebaseFunctions

/// getRewardCodesV1 and redeemRewardV1 over the configured us-central1 Functions instance (the one the other callables
/// use); the member's redemptions are read from `users/{uid}/rewardRedemptions` (owner-only) for the signed-in uid.
final class FirebaseRewardCodesRepository: DIPRewardCodesRepository, @unchecked Sendable {
    enum Failure: Error { case malformedResponse, unauthenticated }

    private let functions: Functions
    private let firestore: Firestore
    private let auth: Auth

    init(functions: Functions, firestore: Firestore, auth: Auth) {
        self.functions = functions
        self.firestore = firestore
        self.auth = auth
    }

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

    /// redeemRewardV1 answers `{ contractVersion, redemption: { rewardId, code, redeemedAt (ISO 8601) }, alreadyRedeemed }`;
    /// a repeat call answers the saved record.
    func redeem(rewardID: String) async throws -> DIPRewardRedemption {
        let request: [String: Any] = ["contractVersion": 1, "rewardId": rewardID]
        let result = try await functions.httpsCallable("redeemRewardV1").call(request)
        guard let data = result.data as? [String: Any], let row = data["redemption"] as? [String: Any],
              let id = row["rewardId"] as? String, let code = row["code"] as? String, DIPRewardCode.isWellFormed(code),
              let stamp = row["redeemedAt"] as? String, let redeemedAt = Self.isoDate(stamp)
        else { throw Failure.malformedResponse }
        return DIPRewardRedemption(rewardID: id, code: code, redeemedAt: redeemedAt)
    }

    func redemptions() async throws -> [String: DIPRewardRedemption] {
        guard let uid = auth.currentUser?.uid else { throw Failure.unauthenticated }
        let snapshot = try await firestore.collection("users").document(uid).collection("rewardRedemptions").getDocuments()
        var redemptions: [String: DIPRewardRedemption] = [:]
        for document in snapshot.documents {
            if let redemption = Self.redemption(id: document.documentID, fields: document.data()) { redemptions[redemption.rewardID] = redemption }
        }
        return redemptions
    }

    /// `users/{uid}/rewardRedemptions/{rewardId}` `{ rewardId, code, redeemedAt: Timestamp }`; a document missing a field
    /// is skipped.
    static func redemption(id: String, fields: [String: Any]) -> DIPRewardRedemption? {
        guard let code = fields["code"] as? String, DIPRewardCode.isWellFormed(code),
              let redeemedAt = (fields["redeemedAt"] as? Timestamp)?.dateValue()
        else { return nil }
        return DIPRewardRedemption(rewardID: fields["rewardId"] as? String ?? id, code: code, redeemedAt: redeemedAt)
    }

    /// ISO 8601 as `Date.toISOString()` writes it (fractional seconds), or without fractions.
    static func isoDate(_ text: String) -> Date? {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = formatter.date(from: text) { return date }
        formatter.formatOptions = [.withInternetDateTime]
        return formatter.date(from: text)
    }
}
