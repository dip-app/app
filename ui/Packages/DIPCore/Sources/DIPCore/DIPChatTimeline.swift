import Foundation

/// One row of the activity chat: a text message, or an album photo someone added during or after the activity.
public enum DIPChatItem: Identifiable, Equatable, Sendable {
    case message(DIPMessage)
    case photo(DIPPhoto, authorName: String, authorAvatar: MediaReference)

    /// Messages and photos live in different collections, so their IDs are prefixed to stay unique in one list.
    public var id: String {
        switch self {
        case .message(let message): "message-" + message.id
        case .photo(let photo, _, _): "photo-" + photo.id
        }
    }
    public var authorID: String {
        switch self {
        case .message(let message): message.authorID
        case .photo(let photo, _, _): photo.uploaderID ?? ""
        }
    }
    public var authorName: String {
        switch self {
        case .message(let message): message.authorName
        case .photo(_, let name, _): name
        }
    }
    public var authorAvatar: MediaReference {
        switch self {
        case .message(let message): message.authorAvatar
        case .photo(_, _, let avatar): avatar
        }
    }
    public var createdAt: Date {
        switch self {
        case .message(let message): message.createdAt
        case .photo(let photo, _, _): photo.createdAt ?? .distantPast
        }
    }
    public var reactionTarget: DIPReactionTarget {
        switch self {
        case .message(let message): .message(message.id)
        case .photo(let photo, _, _): .photo(photo.id)
        }
    }
}

public struct DIPChatGroup: Identifiable, Equatable, Sendable {
    public let items: [DIPChatItem]
    public var id: String { items[0].id }
}

/// Builds the chat list: messages and album photos merged by time, then grouped like `DIPConversationGrouping`
/// (same author, at most five minutes apart, same day).
public enum DIPChatTimeline {
    /// Photos without an uploader or a time (grid-only fixtures) stay out of the chat.
    public static func items(messages: [DIPMessage], photos: [DIPPhoto]) -> [DIPChatItem] {
        let photoItems = photos.compactMap { photo -> DIPChatItem? in
            guard photo.uploaderID != nil, photo.createdAt != nil else { return nil }
            return .photo(photo, authorName: photo.attribution?.name ?? "", authorAvatar: photo.attribution?.avatar ?? .data(Data()))
        }
        return (messages.map(DIPChatItem.message) + photoItems).sorted { ($0.createdAt, $0.id) < ($1.createdAt, $1.id) }
    }

    public static func groups(_ items: [DIPChatItem], maximumGap: TimeInterval = 5 * 60, calendar: Calendar = .current) -> [DIPChatGroup] {
        var groups: [[DIPChatItem]] = []
        for item in items {
            if let previous = groups.last?.last {
                let gap = item.createdAt.timeIntervalSince(previous.createdAt)
                if previous.authorID == item.authorID, !item.authorID.isEmpty,
                   gap >= 0, gap <= max(0, maximumGap),
                   calendar.isDate(previous.createdAt, inSameDayAs: item.createdAt) {
                    groups[groups.count - 1].append(item)
                    continue
                }
            }
            groups.append([item])
        }
        return groups.map(DIPChatGroup.init)
    }

    /// Photos other members added that are not in `seen` (the "N new photos" chip). `seen` is what the album held when
    /// the chat opened, plus what the member has since acknowledged; nil (album not read yet) counts none. The member's
    /// own photos never count.
    public static func newPhotoCount(_ photos: [DIPPhoto], seen: Set<String>?, currentUserID: String) -> Int {
        guard let seen else { return 0 }
        return photos.filter { !seen.contains($0.id) && $0.uploaderID != nil && $0.uploaderID != currentUserID }.count
    }
}

/// Reaction counts for one chat item, in a fixed kind order.
public struct DIPReactionSummary: Equatable, Sendable {
    public struct Entry: Equatable, Sendable, Identifiable {
        public let kind: DIPReactionKind
        public let count: Int
        /// The signed-in member's reaction is this kind.
        public let isMine: Bool
        public var id: String { kind.rawValue }
        public init(kind: DIPReactionKind, count: Int, isMine: Bool) { self.kind = kind; self.count = count; self.isMine = isMine }
    }
    public let entries: [Entry]
    public let mine: DIPReactionKind?

    public init(target: DIPReactionTarget, reactions: [DIPReaction], currentUserID: String) {
        let onTarget = reactions.filter { $0.target == target }
        let mine = onTarget.first { $0.userID == currentUserID }?.kind
        self.mine = mine
        entries = DIPReactionKind.allCases.compactMap { kind in
            let count = onTarget.filter { $0.kind == kind }.count
            return count > 0 ? Entry(kind: kind, count: count, isMine: mine == kind) : nil
        }
    }

    public var isEmpty: Bool { entries.isEmpty }

    /// Choosing a kind the member already gave removes it; any other kind replaces it.
    public static func toggled(current: DIPReactionKind?, chosen: DIPReactionKind) -> DIPReactionKind? {
        current == chosen ? nil : chosen
    }

    /// The local view of `reactions` after the member sets `kind` on `target` (optimistic update before the server confirms).
    public static func applying(_ kind: DIPReactionKind?, target: DIPReactionTarget, userID: String,
                                to reactions: [DIPReaction]) -> [DIPReaction] {
        var result = reactions.filter { !($0.target == target && $0.userID == userID) }
        if let kind { result.append(DIPReaction(target: target, userID: userID, kind: kind)) }
        return result
    }
}

/// Who is typing, as shown above the composer.
public enum DIPTypingText {
    /// Others typing at `now`, oldest-first by name for a stable line; the member's own entry is left out.
    public static func active(_ members: [DIPTypingMember], currentUserID: String, now: Date) -> [DIPTypingMember] {
        members.filter { $0.userID != currentUserID && $0.expiresAt > now }.sorted { $0.name < $1.name }
    }

    /// Throttle for sending "typing": write again only when the last write is older than this.
    public static let refreshInterval: TimeInterval = 4
    /// Lifetime of one "typing" write (the rules accept at most 30 s ahead, which leaves room for a fast phone clock).
    public static let lifetime: TimeInterval = 8
}
