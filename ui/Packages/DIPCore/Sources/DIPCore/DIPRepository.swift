import Foundation

/// UI depends only on this protocol. Implementations own state, validation and persistence.
/// A future Firebase adapter merges only authorized, scoped listeners into this projection.
public protocol DIPRepository: Sendable {
    func observe() async -> AsyncThrowingStream<DIPAppSnapshot, Error>
    func setRSVP(eventID: String, going: Bool) async throws
    func setChallengeJoined(challengeID: String, joined: Bool) async throws
    func updateProfile(_ edit: ProfileEdit) async throws
    func sendMessage(eventID: String, messageID: String, text: String) async throws
    /// Per-event notification preference; nil when the adapter has none (defaults in DIPNotificationLevel.swift).
    func notificationLevel(eventID: String) async throws -> DIPNotificationLevel?
    func setNotificationLevel(eventID: String, level: DIPNotificationLevel) async throws
    func addPhotos(eventID: String, photos: [PhotoUpload]) async throws
    /// Uploads one prepared photo, reporting progress in 0...1, and returns the published album photo ID.
    /// Retrying with the same `PhotoUpload.id` must never publish the photo twice.
    func uploadPhoto(eventID: String, photo: PhotoUpload, progress: @escaping @Sendable (Double) -> Void) async throws -> String
    func addPhotoComment(eventID: String, photoID: String, commentID: String, text: String) async throws
    func discardUpload(uploadID: String) async
    /// The stored photo bytes at original resolution (at most 2048 px JPEG, location removed), read through the signed-in
    /// Storage session. Used only to save a photo to the member's library; adapters without a store refuse.
    func originalPhotoData(eventID: String, photoID: String) async throws -> Data
    /// Puts the member's reaction on a chat item, replacing their previous one; nil removes it.
    func setReaction(eventID: String, target: DIPReactionTarget, kind: DIPReactionKind?) async throws
    /// Tells the other members of the chat that this member is (or stopped) typing. Best effort: never throws.
    func setTyping(eventID: String, isTyping: Bool) async
}

/// Text shown to the member when a command is refused. Build it only from a localized catalog lookup
/// (`String(localized:)`) or a failure type's localized `message`, never from server or SDK text: adapters map server
/// reasons to their own failure cases first.
public struct DIPMemberMessage: Equatable, Sendable {
    public let text: String
    public init(localized text: String) { self.text = text }
}

public enum DIPRepositoryError: Error, Equatable, Sendable {
    case notFound(String)
    /// The command was refused for a reason the member can act on; the message is shown as is.
    case rejected(DIPMemberMessage)
    /// Test and preview fault injection (mock repositories only).
    case injectedFailure(String)

    /// The member-facing text of a refusal, or nil for the other cases (screens then use their own generic copy).
    public var memberMessage: String? {
        if case .rejected(let message) = self, !message.text.isEmpty { return message.text }
        return nil
    }
}

public extension DIPRepository {
    /// Adapters without challenge support refuse instead of pretending to join.
    func setChallengeJoined(challengeID: String, joined: Bool) async throws {
        throw DIPRepositoryError.rejected(DIPMemberMessage(localized: String(localized: "repository.error.challengesUnavailable", defaultValue: "Challenges aren’t available yet", bundle: .module, comment: "Error when the data source has no challenge support")))
    }

    func originalPhotoData(eventID: String, photoID: String) async throws -> Data {
        throw DIPRepositoryError.notFound(String(localized: "repository.error.photoUnavailable", defaultValue: "This photo can’t be saved right now", bundle: .module, comment: "Error when the original photo cannot be fetched for saving"))
    }

    func setReaction(eventID: String, target: DIPReactionTarget, kind: DIPReactionKind?) async throws {
        throw DIPRepositoryError.rejected(DIPMemberMessage(localized: String(localized: "repository.error.reactionsUnavailable", defaultValue: "Reactions aren’t available yet", bundle: .module, comment: "Error when the data source has no chat reaction support")))
    }

    func setTyping(eventID: String, isTyping: Bool) async {}

    /// The member removed a failed upload draft: adapters that reserve a slot per upload release it.
    func discardUpload(uploadID: String) async {}

    /// Adapters without a per-photo pipeline import the photo through `addPhotos` (in-memory fixtures).
    func uploadPhoto(eventID: String, photo: PhotoUpload, progress: @escaping @Sendable (Double) -> Void) async throws -> String {
        try await addPhotos(eventID: eventID, photos: [photo])
        progress(1)
        return photo.id
    }
}
