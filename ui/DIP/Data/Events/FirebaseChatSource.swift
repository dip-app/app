import DIPCore
import Foundation
@preconcurrency import FirebaseFirestore

// Activity chat and notification preference against the deployed rules: going RSVP, own author, trimmed
// 1-1000 characters, writable until 24 h after the event ends; subscriptions/{uid} holds {level, updatedAt}.

private final class WriteGate: @unchecked Sendable {
    private let lock = NSLock()
    private var done = false
    func once(_ body: () -> Void) { lock.lock(); defer { lock.unlock() }; guard !done else { return }; done = true; body() }
}

extension FirebaseParticipationSource: ChatSource {
    private func eventRef(_ scope: EventReadScope, _ eventID: String) -> DocumentReference {
        firestore.collection("companies").document(scope.companyID).collection("events").document(eventID)
    }

    func observeMessages(scope: EventReadScope, eventID: String) -> AsyncThrowingStream<[ChatMessageRecord], Error> {
        let id = UUID()
        return AsyncThrowingStream { continuation in
            guard !stopped, MemberEventsRepository.validID(eventID), MemberEventsRepository.validID(scope.companyID) else {
                continuation.finish(throwing: ChatFailure.unauthenticated); return
            }
            // Rules require a limit <= 100; ordering by createdAt needs only the automatic single-field index.
            let query = eventRef(scope, eventID).collection("messages")
                .order(by: "createdAt", descending: true).limit(to: 100)
            chatListeners[id] = query.addSnapshotListener(includeMetadataChanges: true) { snapshot, error in
                if let error { continuation.finish(throwing: Self.chatFailure(error)); return }
                guard let snapshot else { continuation.finish(throwing: ChatFailure.unavailable); return }
                let records = snapshot.documents.compactMap { document -> ChatMessageRecord? in
                    // `.estimate` shows a pending local send immediately with an estimated server time.
                    Self.chatRecord(id: document.documentID, fields: document.data(with: .estimate),
                                    companyID: scope.companyID, eventID: eventID)
                }
                continuation.yield(records.sorted { ($0.createdAt, $0.id) < ($1.createdAt, $1.id) })
            }
            continuation.onTermination = { [weak self] _ in
                Task { @MainActor in self?.chatListeners.removeValue(forKey: id)?.remove() }
            }
        }
    }

    func sendMessage(scope: EventReadScope, eventID: String, messageID: String, text: String, author: ChatAuthor) async throws {
        guard !stopped else { throw ChatFailure.unauthenticated }
        guard MemberEventsRepository.validID(eventID), ChatFailure.validMessageID(messageID) else { throw ChatFailure.unknown }
        let trimmed = try ChatFailure.validated(text)
        let ref = eventRef(scope, eventID).collection("messages").document(messageID)
        let data: [String: Any] = [
            "companyId": scope.companyID, "eventId": eventID, "authorId": scope.uid,
            "authorName": author.name, "authorAvatarId": author.avatarID, "text": trimmed,
            "createdAt": FieldValue.serverTimestamp()]
        do {
            try await Self.write { completion in ref.setData(data, completion: completion) }
        } catch {
            var failure = Self.chatFailure(error)
            if failure == .notGoing {
                // A retry of an already-committed message is denied as an update: that is success.
                if let existing = try? await ref.getDocument(), existing.exists,
                   existing.get("authorId") as? String == scope.uid, existing.get("text") as? String == trimmed { return }
                failure = await closedOrNotGoing(scope: scope, eventID: eventID)
            }
            throw failure
        }
    }

    func notificationLevel(scope: EventReadScope, eventID: String) async throws -> DIPNotificationLevel? {
        guard !stopped, MemberEventsRepository.validID(eventID) else { throw ChatFailure.unauthenticated }
        do {
            let document = try await eventRef(scope, eventID).collection("subscriptions").document(scope.uid).getDocument()
            // A missing document means "none" (rules); joining creates "changes" server-side.
            return (document.get("level") as? String).flatMap(DIPNotificationLevel.init(rawValue:)) ?? DIPNotificationLevel.none
        } catch { throw Self.chatFailure(error) }
    }

    func setNotificationLevel(scope: EventReadScope, eventID: String, level: DIPNotificationLevel) async throws {
        guard !stopped, MemberEventsRepository.validID(eventID) else { throw ChatFailure.unauthenticated }
        let ref = eventRef(scope, eventID).collection("subscriptions").document(scope.uid)
        let data: [String: Any] = ["level": level.rawValue, "updatedAt": FieldValue.serverTimestamp()]
        do { try await Self.write { completion in ref.setData(data, completion: completion) } }
        catch { throw Self.chatFailure(error) }
    }

    func observeReactions(scope: EventReadScope, eventID: String) -> AsyncThrowingStream<[DIPReaction], Error> {
        // Rules allow lists of at most 500; one document per member per item. Newest first, so a very busy chat drops
        // its oldest reactions rather than all photo reactions (IDs sort by target type).
        listen(scope: scope, eventID: eventID, query: eventRef(scope, eventID).collection("chatReactions")
            .order(by: "createdAt", descending: true).limit(to: 500)) { document in
            Self.reaction(fields: document.data(with: .estimate), companyID: scope.companyID, eventID: eventID)
        }
    }

    func setReaction(scope: EventReadScope, eventID: String, target: DIPReactionTarget, kind: DIPReactionKind?) async throws {
        guard !stopped else { throw ChatFailure.unauthenticated }
        guard MemberEventsRepository.validID(eventID), Self.validTargetID(target.id) else { throw ChatFailure.unknown }
        let ref = eventRef(scope, eventID).collection("chatReactions")
            .document("\(target.kind.rawValue)_\(target.id)_\(scope.uid)")
        do {
            if let kind {
                // A full set: create, or a kind-only change of the member's own reaction (createdAt is kept by merge).
                let existing = try? await ref.getDocument(source: .cache)
                if existing?.exists == true {
                    try await Self.write { completion in ref.updateData(["kind": kind.rawValue], completion: completion) }
                } else {
                    let data: [String: Any] = [
                        "companyId": scope.companyID, "eventId": eventID, "targetType": target.kind.rawValue,
                        "targetId": target.id, "userId": scope.uid, "kind": kind.rawValue,
                        "createdAt": FieldValue.serverTimestamp()]
                    do { try await Self.write { completion in ref.setData(data, completion: completion) } }
                    catch where Self.chatFailure(error) == .notGoing {
                        // The reaction exists on the server but not in the cache: a full set counts as an update of
                        // createdAt, which the rules refuse. Change only the kind instead.
                        try await Self.write { completion in ref.updateData(["kind": kind.rawValue], completion: completion) }
                    }
                }
            } else {
                try await Self.write { completion in ref.delete(completion: completion) }
            }
        } catch {
            let failure = Self.chatFailure(error)
            throw failure == .notGoing ? await closedOrNotGoing(scope: scope, eventID: eventID) : failure
        }
    }

    func observeTyping(scope: EventReadScope, eventID: String) -> AsyncThrowingStream<[DIPTypingMember], Error> {
        // Latest expiry first: stale documents (an app killed mid-typing) never push live typists out of the 50.
        listen(scope: scope, eventID: eventID, query: eventRef(scope, eventID).collection("typing")
            .order(by: "expiresAt", descending: true).limit(to: 50)) { document in
            let fields = document.data()
            guard fields["companyId"] as? String == scope.companyID, fields["eventId"] as? String == eventID,
                  let userID = fields["userId"] as? String, let name = fields["name"] as? String,
                  let expiresAt = (fields["expiresAt"] as? Timestamp)?.dateValue() else { return nil }
            return DIPTypingMember(userID: userID, name: name, expiresAt: expiresAt)
        }
    }

    func setTyping(scope: EventReadScope, eventID: String, name: String, expiresAt: Date?) async throws {
        guard !stopped, MemberEventsRepository.validID(eventID) else { throw ChatFailure.unauthenticated }
        let ref = eventRef(scope, eventID).collection("typing").document(scope.uid)
        if let expiresAt {
            let data: [String: Any] = ["companyId": scope.companyID, "eventId": eventID, "userId": scope.uid,
                                       "name": name, "expiresAt": Timestamp(date: expiresAt)]
            try await Self.write(timeout: .seconds(5)) { completion in ref.setData(data, completion: completion) }
        } else {
            try await Self.write(timeout: .seconds(5)) { completion in ref.delete(completion: completion) }
        }
    }

    /// A live list listener registered with the chat listeners (removed by `stopChat`).
    private func listen<T: Sendable>(scope: EventReadScope, eventID: String, query: Query,
                                     map: @escaping @Sendable (QueryDocumentSnapshot) -> T?) -> AsyncThrowingStream<[T], Error> {
        let id = UUID()
        return AsyncThrowingStream { continuation in
            guard !stopped, MemberEventsRepository.validID(eventID), MemberEventsRepository.validID(scope.companyID) else {
                continuation.finish(throwing: ChatFailure.unauthenticated); return
            }
            chatListeners[id] = query.addSnapshotListener { snapshot, error in
                if let error { continuation.finish(throwing: Self.chatFailure(error)); return }
                guard let snapshot else { continuation.finish(throwing: ChatFailure.unavailable); return }
                continuation.yield(snapshot.documents.compactMap(map))
            }
            continuation.onTermination = { [weak self] _ in
                Task { @MainActor in self?.chatListeners.removeValue(forKey: id)?.remove() }
            }
        }
    }

    nonisolated static func reaction(fields: [String: Any], companyID: String, eventID: String) -> DIPReaction? {
        guard fields["companyId"] as? String == companyID, fields["eventId"] as? String == eventID,
              let type = (fields["targetType"] as? String).flatMap(DIPReactionTarget.Kind.init(rawValue:)),
              let targetID = fields["targetId"] as? String, let userID = fields["userId"] as? String,
              let kind = (fields["kind"] as? String).flatMap(DIPReactionKind.init(rawValue:)) else { return nil }
        return DIPReaction(target: DIPReactionTarget(kind: type, id: targetID), userID: userID, kind: kind)
    }

    /// Same as the rules: 1-128 of A-Z a-z 0-9 _ -.
    nonisolated static func validTargetID(_ id: String) -> Bool {
        (1...128).contains(id.count) && id.allSatisfy { $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "_" || $0 == "-") }
    }

    func stopChat() { chatListeners.values.forEach { $0.remove() }; chatListeners.removeAll() }

    /// Distinguishes a closed chat (cancelled event or 24 h after the end) from a missing "going" RSVP.
    private func closedOrNotGoing(scope: EventReadScope, eventID: String) async -> ChatFailure {
        guard let event = try? await eventRef(scope, eventID).getDocument(), event.exists else { return .notGoing }
        if event.get("status") as? String == "cancelled" { return .closed }
        if let end = (event.get("endTime") as? Timestamp)?.dateValue(), Date() > end.addingTimeInterval(86_400) { return .closed }
        return .notGoing
    }

    /// How a write ended: acknowledged by the server, or still queued by Firestore after `timeout` (offline or slow).
    enum WriteOutcome: Equatable, Sendable { case committed, pending }

    /// Completion-based write. Firestore keeps an unacknowledged write queued and delivers it later, so running out of
    /// time is `.pending`, not a failure: failing it would show a ghost message plus a duplicate once the member edits
    /// and resends under a new ID. Real errors (denied, invalid) still throw. Idempotent on the document ID.
    @discardableResult
    static func write(timeout: Duration = .seconds(15), _ start: (@escaping (Error?) -> Void) -> Void) async throws -> WriteOutcome {
        try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<WriteOutcome, Error>) in
            let gate = WriteGate()
            start { error in gate.once { if let error { continuation.resume(throwing: error) } else { continuation.resume(returning: .committed) } } }
            Task { try? await Task.sleep(for: timeout); gate.once { continuation.resume(returning: .pending) } }
        }
    }

    nonisolated static func chatRecord(id: String, fields: [String: Any], companyID: String, eventID: String) -> ChatMessageRecord? {
        guard fields["companyId"] as? String == companyID, fields["eventId"] as? String == eventID,
              let authorID = fields["authorId"] as? String, let text = fields["text"] as? String,
              let createdAt = (fields["createdAt"] as? Timestamp)?.dateValue() else { return nil }
        return ChatMessageRecord(id: id, authorID: authorID, authorName: fields["authorName"] as? String ?? "",
                                 text: text, createdAt: createdAt)
    }

    nonisolated static func chatFailure(_ error: Error) -> ChatFailure {
        if let failure = error as? ChatFailure { return failure }
        let error = error as NSError
        guard error.domain == FirestoreErrorDomain else { return .unknown }
        switch FirestoreErrorCode.Code(rawValue: error.code) {
        case .unauthenticated: return .unauthenticated
        case .permissionDenied: return .notGoing
        case .unavailable, .deadlineExceeded: return .unavailable
        default: return .unknown
        }
    }
}
