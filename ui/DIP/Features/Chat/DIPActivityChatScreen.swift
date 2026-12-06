import DIPCore
import DIPDesignSystem
import PhotosUI
import SwiftUI

/// Native design-system composition; no high-fidelity chat frame was supplied.
/// Conversation values arrive through repository observation, never a local append.
/// Album photos added during or after the activity appear in the conversation as photo bubbles; members react to any
/// message or photo with a double tap (heart) or a long press (heart or thumbs up).
struct DIPActivityChatScreen: View {
    let eventTitle: String
    let messages: [DIPMessage]
    let currentUserID: String
    let onSend: (_ messageID: String, _ text: String) async throws -> Void
    /// Per-event notification preference (bell menu, top left). Hidden when `nil` (adapter without preferences).
    var notificationLevel: DIPNotificationLevel?
    var onSetNotificationLevel: ((DIPNotificationLevel) async -> Void)?
    /// Album photos of the activity (shown in the conversation by time) and the reactions on chat items.
    var photos: [DIPPhoto] = []
    var reactions: [DIPReaction] = []
    var typing: [DIPTypingMember] = []
    /// Reacting; nil hides reactions (adapter without support). A nil kind removes the member's reaction.
    var onReact: ((DIPReactionTarget, DIPReactionKind?) async throws -> Void)?
    /// The member started (true) or stopped (false) typing.
    var onTyping: ((Bool) -> Void)?
    /// Photo sharing from the composer through the album upload queue; nil (or 0 left) hides the photo button.
    var eventID: String = ""
    var uploads: AlbumUploadQueue?
    var photoSelectionLimit = 0
    /// Opens a photo in the album viewer / opens the album.
    var onOpenPhoto: ((String) -> Void)?
    var onOpenAlbum: (() -> Void)?
    /// False until the album's first read arrives: photos present then are "already seen", later ones are new.
    var photosLoaded = true
    /// Review captures only: holds the double-tap heart over this chat item (e.g. "message-m4"), opens the chat at
    /// an item instead of the latest, and counts every coworker photo as new (the "N new photos" chip).
    var heldHeartItemID: String?
    var reviewScrollItemID: String?
    var reviewShowsNewPhotos = false

    @Environment(\.dismiss) private var dismiss
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var draft = ""
    @State private var followsLatest = true
    @State private var composerFocused = false
    @State private var composerHeight: CGFloat = 0
    @State private var isSending = false
    @State private var sendError: String?
    @State private var retryIntent: SendIntent?
    @State private var reactionError: String?
    /// The member's latest choice per item until the server's reactions catch up (a fast second double tap must
    /// undo the first even before the listener has delivered it).
    @State private var pendingReactions: [DIPReactionTarget: DIPReactionKind?] = [:]
    /// The item whose big heart is popping after a double tap.
    @State private var poppedHeart: String?
    @State private var pickerItems: [PhotosPickerItem] = []
    /// Photos present when the chat opened, plus those acknowledged since (album opened from the pill, or the pill
    /// gave way to the member's own upload). Fresh on every open, so photos already in the album never count as new.
    @State private var seenPhotoIDs: Set<String>?
    /// The member's current upload run, kept after its drafts leave the queue so the status pill can count it.
    @State private var uploadRun = ChatUploadRun()

    // The deployed chat rules accept 1 to 1000 characters.
    private static let maximumLength = 1_000
    private static let bottomAnchor = "chat-bottom"

    private struct SendIntent {
        let id: String
        let text: String
    }

    private var trimmedDraft: String {
        draft.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private var canSend: Bool {
        !isSending && !trimmedDraft.isEmpty && draft.count <= Self.maximumLength
    }

    private var items: [DIPChatItem] { DIPChatTimeline.items(messages: messages, photos: photos) }

    /// Server reactions with the member's not-yet-confirmed choices applied on top.
    private var shownReactions: [DIPReaction] {
        pendingReactions.reduce(reactions) { list, pending in
            DIPReactionSummary.applying(pending.value, target: pending.key, userID: currentUserID, to: list)
        }
    }

    /// Uploads started from this chat (or the album) that are not yet in the album: shown as own photo drafts.
    private var drafts: [AlbumUploadQueue.Item] {
        guard let uploads else { return [] }
        let published = Set(photos.map(\.id))
        return uploads.items(for: eventID).filter { item in
            if case .done(let photoID) = item.state { return !published.contains(photoID) }
            return true
        }
    }

    /// Every draft of this event in the queue, including finished ones still settling.
    private var queueItems: [AlbumUploadQueue.Item] { uploads?.items(for: eventID) ?? [] }

    private var photoStatus: ChatPhotoStatus.Display {
        if let fixture = ChatUploadFixture.current { return fixture.display }
        return ChatPhotoStatus.display(run: uploadRun.items, newPhotoCount: onOpenAlbum == nil ? 0 : newPhotoCount)
    }

    /// Which pill is showing, for the insert/remove animation (progress changes animate inside the pill).
    private var photoStatusPhase: Int {
        switch photoStatus {
        case .hidden: 0
        case .uploading: 1
        case .finished: 2
        case .partial: 3
        case .newPhotos: 4
        }
    }

    private var newPhotoCount: Int {
        DIPChatTimeline.newPhotoCount(photos, seen: seenPhotoIDs, currentUserID: currentUserID)
    }

    var body: some View {
        VStack(spacing: 0) {
            // The shared sheet header (title pill, event name under it, bell beside the round close), like every other sheet.
            InviteSheetHeader(
                title: String(localized: "Activity Chat"), subtitle: eventTitle, closeIdentifier: "event.chat.done",
                accessory: notificationLevel.map { AnyView(notificationMenu($0)) }, onClose: { dismiss() })
            ScrollViewReader { scroll in
                GeometryReader { viewport in
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 18) {
                        if items.isEmpty && drafts.isEmpty {
                            emptyConversation
                        } else {
                            let groups = DIPChatTimeline.groups(items)
                            ForEach(Array(groups.enumerated()), id: \.element.id) { index, group in
                                if index == 0 || !Calendar.current.isDate(
                                    groups[index - 1].items[0].createdAt, inSameDayAs: group.items[0].createdAt) {
                                    dateSeparator(group.items[0].createdAt)
                                }
                                VStack(alignment: .leading, spacing: 6) {
                                    ForEach(Array(group.items.enumerated()), id: \.element.id) { index, item in
                                        row(item, first: index == 0, last: index == group.items.count - 1)
                                    }
                                }
                                .accessibilityElement(children: .contain)
                                .accessibilityIdentifier("event.chat.group.\(group.id)")
                            }
                            ForEach(drafts) { draftRow($0) }
                        }
                        typingRow
                            .animation(DIPMotion.quick(reduceMotion: reduceMotion), value: typing)
                        Color.clear.frame(height: 1).id(Self.bottomAnchor)
                            .background(GeometryReader { geometry in
                                Color.clear.preference(key: ChatBottomPosition.self,
                                    value: geometry.frame(in: .named("chat-scroll")).maxY)
                            })
                    }
                    .padding(20)
                    // A reaction arriving (or a chip appearing under a bubble) settles instead of jumping.
                    .animation(reduceMotion ? .easeOut(duration: 0.12) : .spring(response: 0.25, dampingFraction: 1), value: shownReactions)
                }
                .coordinateSpace(name: "chat-scroll")
                .onPreferenceChange(ChatBottomPosition.self) { bottom in
                    followsLatest = bottom >= 0 && bottom <= max(0, viewport.size.height - composerHeight) + 80
                }
                .onPreferenceChange(ChatComposerHeight.self) { composerHeight = $0 }
                .onChange(of: viewport.size.height) { _, _ in
                    if composerFocused { scrollToBottom(scroll) }
                }
                .onChange(of: composerFocused) { _, focused in
                    if focused { scrollToBottom(scroll) }
                }
                .scrollDismissesKeyboard(.interactively)
                .accessibilityIdentifier("event.chat.messages")
                .background(DIPTokens.Color.surfaceDefault.swiftUIColor)
                .safeAreaInset(edge: .bottom, spacing: 0) {
                    VStack(spacing: 10) {
                        if photoStatus != .hidden {
                            photoStatusPill
                                .padding(.horizontal, 20)
                                .transition(reduceMotion ? .opacity : .move(edge: .bottom).combined(with: .opacity))
                        }
                        composer
                    }
                    .animation(DIPMotion.quick(reduceMotion: reduceMotion), value: photoStatusPhase)
                }
                .task {
                    await Task.yield()
                    scroll.scrollTo(Self.bottomAnchor, anchor: .bottom)
                    // Lazy rows (photos especially) settle their heights after the first pass (and the sheet is still sliding in): land on the latest again.
                    try? await Task.sleep(for: .milliseconds(600))
                    if let reviewScrollItemID { scroll.scrollTo(reviewScrollItemID, anchor: .center) }
                    else { scroll.scrollTo(Self.bottomAnchor, anchor: .bottom) }
                }
                .onChange(of: items.map(\.id) + drafts.map(\.id)) { previous, current in
                    let added = Set(current).subtracting(previous)
                    let ownAdded = items.contains { added.contains($0.id) && $0.authorID == currentUserID }
                        || drafts.contains { added.contains($0.id) }
                    if !added.isEmpty, followsLatest || ownAdded { scrollToBottom(scroll) }
                }
                .onChange(of: typingNames.isEmpty) { _, empty in
                    if !empty, followsLatest { scrollToBottom(scroll) }
                }
                }
            }
        }
        .background(DIPTokens.Color.surfaceDefault.swiftUIColor)
        .presentationDragIndicator(.visible)
        .tint(DIPTokens.Color.navigationBackground.swiftUIColor)
        .preferredColorScheme(.light)
        .onAppear { if photosLoaded, seenPhotoIDs == nil { markPhotosSeen() } }
        .onChange(of: photosLoaded) { _, loaded in if loaded, seenPhotoIDs == nil { markPhotosSeen() } }
        .onChange(of: photos.map(\.id)) { _, ids in
            uploads?.reconcile(eventID: eventID, publishedPhotoIDs: Set(ids))
        }
        .onChange(of: queueItems, initial: true) { _, items in
            let showedNewPhotos = if case .newPhotos = photoStatus { true } else { false }
            uploadRun.update(queue: items.map { (id: $0.id, state: ChatPhotoStatus.ItemState($0.state)) })
            // The member's own upload replaced the others'-photos pill: those photos were shown, so the pill must not
            // come back with them once the upload settles.
            if showedNewPhotos, !uploadRun.ids.isEmpty { acknowledgePhotos() }
        }
        // A run that landed completely shows its success briefly, then the pill steps aside.
        .task(id: uploadRun.isComplete) {
            guard uploadRun.isComplete else { return }
            try? await Task.sleep(for: .seconds(2.5))
            guard !Task.isCancelled, uploadRun.isComplete else { return }
            uploadRun.reset()
        }
        // Drop only the choices the server now shows: clearing all of them on any update made a fast second tap
        // flicker back to the first tap's state until its own write arrived.
        .onChange(of: reactions) { _, server in
            pendingReactions = pendingReactions.filter { target, kind in
                DIPReactionSummary(target: target, reactions: server, currentUserID: currentUserID).mine != kind
            }
        }
        .onChange(of: draft) { _, text in
            onTyping?(!text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        }
        .onDisappear { onTyping?(false) }
        .onChange(of: pickerItems) { _, selection in importSelection(selection) }
        .alert(String(localized: "chat.reaction.errorTitle", defaultValue: "Couldn’t react", comment: "Title of the alert when a chat reaction could not be saved"),
               isPresented: Binding(get: { reactionError != nil }, set: { if !$0 { reactionError = nil } })) {
            Button("OK") { reactionError = nil }
        } message: { Text(reactionError ?? "") }
    }

    /// Every photo in the album now counts as seen (no "N new photos" for them for as long as the chat stays open).
    private func acknowledgePhotos() {
        seenPhotoIDs = (seenPhotoIDs ?? []).union(photos.map(\.id))
    }

    private func markPhotosSeen() {
        seenPhotoIDs = reviewShowsNewPhotos ? Set(photos.filter { $0.uploaderID == currentUserID }.map(\.id)) : Set(photos.map(\.id))
    }

    /// Per-event notification level: the bell opens a menu of levels (checkmark on the current one).
    private func notificationMenu(_ current: DIPNotificationLevel) -> some View {
        Menu {
            ForEach(DIPNotificationLevel.allCases, id: \.self) { level in
                Button {
                    Task { await onSetNotificationLevel?(level) }
                } label: {
                    Label {
                        Text(level.title); Text(level.summary)
                    } icon: {
                        if level == current { Image(systemName: "checkmark") }
                    }
                }
                .accessibilityIdentifier("event.chat.notifications.\(level.rawValue)")
            }
        } label: {
            InviteSheetHeader.circle(systemName: current == .none ? "bell.slash" : "bell")
        }
        .buttonStyle(DIPPressFeedbackStyle())
        .accessibilityLabel("Notifications: \(current.title)")
        .accessibilityIdentifier("event.chat.notifications")
    }

    private var emptyConversation: some View {
        VStack(spacing: 12) {
            Image(systemName: "bubble.left.and.bubble.right")
                .font(.system(size: 34)).foregroundStyle(DIPTokens.Color.actionPrimary.swiftUIColor)
                .accessibilityHidden(true)
            Text("Start the conversation")
                .font(DIPReferenceAssets.font("Figtree-Bold", size: 22, relativeTo: .title2))
            Text("Say hello to the people joining \(eventTitle).")
                .font(DIPReferenceAssets.font("Inter-Regular", size: 14))
                .foregroundStyle(.secondary).multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity).padding(.vertical, 60)
        .accessibilityIdentifier("event.chat.empty")
    }

    /// "Today", "Yesterday", "Thu, Dec 4", or "Dec 4, 2025" for another year.
    static func separatorTitle(_ date: Date, now: Date = .now, calendar: Calendar = .current) -> String {
        if calendar.isDate(date, inSameDayAs: now) {
            return String(localized: "chat.day.today", defaultValue: "Today", comment: "Activity chat day separator for messages sent today")
        }
        if let yesterday = calendar.date(byAdding: .day, value: -1, to: now), calendar.isDate(date, inSameDayAs: yesterday) {
            return String(localized: "chat.day.yesterday", defaultValue: "Yesterday", comment: "Activity chat day separator for messages sent yesterday")
        }
        if calendar.isDate(date, equalTo: now, toGranularity: .year) {
            return date.formatted(.dateTime.weekday(.abbreviated).month(.abbreviated).day())
        }
        return date.formatted(date: .abbreviated, time: .omitted)
    }

    private func dateSeparator(_ date: Date) -> some View {
        Text(Self.separatorTitle(date))
            .accessibilityAddTraits(.isHeader)
            .font(DIPReferenceAssets.font("Inter-Regular", size: 12, relativeTo: .caption))
            .foregroundStyle(.secondary)
            .padding(.horizontal, 12).padding(.vertical, 6)
            .background(DIPTokens.Color.surfaceMuted.swiftUIColor, in: Capsule())
            .frame(maxWidth: .infinity)
    }

    // MARK: Rows

    @ViewBuilder private func row(_ item: DIPChatItem, first: Bool, last: Bool) -> some View {
        let summary = DIPReactionSummary(target: item.reactionTarget, reactions: shownReactions, currentUserID: currentUserID)
        // Without chips the bubble keeps no room for them underneath.
        if onReact != nil, !summary.isEmpty {
            bubble(item, first: first, last: last, summary: summary) { reactionChips(item, summary: summary) }
        } else {
            bubble(item, first: first, last: last, summary: summary) { EmptyView() }
        }
    }

    private func bubble<Chips: View>(_ item: DIPChatItem, first: Bool, last: Bool, summary: DIPReactionSummary,
                                     @ViewBuilder chips: () -> Chips) -> some View {
        let isOwn = item.authorID == currentUserID
        return DIPConversationBubble(
            authorName: item.authorName, timestamp: item.createdAt, isOwn: isOwn,
            showsAuthor: first, showsTimestamp: last, showsAvatar: last,
            accessibilityContent: accessibilityContent(item, summary: summary), identifier: identifier(item),
            avatar: { DIPMedia(item.authorAvatar).scaledToFill() },
            content: { bubbleContent(item, isOwn: isOwn) },
            reactions: chips,
            actions: { reactionActions(item, summary: summary) })
    }

    private func identifier(_ item: DIPChatItem) -> String {
        switch item {
        case .message(let message): "event.chat.message.\(message.id)"
        case .photo(let photo, _, _): "event.chat.photo.\(photo.id)"
        }
    }

    private func accessibilityContent(_ item: DIPChatItem, summary: DIPReactionSummary) -> String {
        let base: String = switch item {
        case .message(let message): message.text
        case .photo: String(localized: "chat.photo.label", defaultValue: "Photo", comment: "VoiceOver label of a photo shown in the activity chat")
        }
        let counts = summary.entries.map { DIPReactionChip.accessibilityLabel(kind: $0.kind.chipKind, count: $0.count) }
        return ([base] + counts).joined(separator: ", ")
    }

    @ViewBuilder private func bubbleContent(_ item: DIPChatItem, isOwn: Bool) -> some View {
        Group {
            switch item {
            case .message(let message):
                DIPConversationText(text: message.text, isOwn: isOwn, selectable: onReact == nil)
            case .photo(let photo, _, _):
                photoBubble(photo.image)
            }
        }
        .overlay {
            if poppedHeart == item.id || heldHeartItemID == item.id {
                HeartPop(reduceMotion: reduceMotion, holds: heldHeartItemID == item.id)
            }
        }
        .contentShape(RoundedRectangle(cornerRadius: 20))
        .onTapGesture(count: 2) { doubleTap(item) }
        .onTapGesture { if case .photo(let photo, _, _) = item { onOpenPhoto?(photo.id) } }
        .contextMenu { contextMenu(item) }
    }

    /// The promo's photo message: 4:3, the text bubble's 20 pt radius, no border or caption.
    private func photoBubble(_ image: MediaReference) -> some View {
        Color(DIPTokens.Color.surfaceMuted.swiftUIColor)
            .frame(width: 220, height: 165)
            .overlay { DIPMedia(image).scaledToFill() }
            .clipShape(RoundedRectangle(cornerRadius: 20))
    }

    private func reactionChips(_ item: DIPChatItem, summary: DIPReactionSummary) -> some View {
        HStack(spacing: 5) {
                ForEach(summary.entries) { entry in
                    DIPReactionChip(kind: entry.kind.chipKind, count: entry.count, isMine: entry.isMine) {
                        react(item, kind: DIPReactionSummary.toggled(current: summary.mine, chosen: entry.kind))
                    }
                    .accessibilityIdentifier("\(identifier(item)).reaction.\(entry.kind.rawValue)")
                    .transition(.scale(scale: 0.4).combined(with: .opacity))
            }
        }
        .animation(reduceMotion ? .easeOut(duration: 0.12) : .spring(response: 0.25, dampingFraction: 1), value: summary)
    }

    @ViewBuilder private func contextMenu(_ item: DIPChatItem) -> some View {
        if onReact != nil {
            let mine = DIPReactionSummary(target: item.reactionTarget, reactions: shownReactions, currentUserID: currentUserID).mine
            ForEach(DIPReactionKind.allCases, id: \.self) { kind in
                Button { react(item, kind: DIPReactionSummary.toggled(current: mine, chosen: kind)) } label: {
                    Label(kind.actionTitle(given: mine == kind), systemImage: mine == kind ? kind.symbol : kind.outlineSymbol)
                }
            }
        }
        if case .message(let message) = item {
            Button { UIPasteboard.general.string = message.text } label: {
                Label(String(localized: "chat.menu.copy", defaultValue: "Copy", comment: "Chat message menu: copy the text"), systemImage: "doc.on.doc")
            }
        }
    }

    @ViewBuilder private func reactionActions(_ item: DIPChatItem, summary: DIPReactionSummary) -> some View {
        if case .photo(let photo, _, _) = item, let onOpenPhoto {
            Button(String(localized: "chat.photo.open", defaultValue: "Open photo", comment: "VoiceOver action on a photo in the activity chat: opens it in the album viewer")) { onOpenPhoto(photo.id) }
        }
        if onReact != nil {
            ForEach(DIPReactionKind.allCases, id: \.self) { kind in
                Button(kind.actionTitle(given: summary.mine == kind)) {
                    react(item, kind: DIPReactionSummary.toggled(current: summary.mine, chosen: kind))
                }
            }
        }
    }

    /// Double tap toggles the member's heart; the big heart pops only when one is given.
    private func doubleTap(_ item: DIPChatItem) {
        guard onReact != nil else { return }
        let mine = DIPReactionSummary(target: item.reactionTarget, reactions: shownReactions, currentUserID: currentUserID).mine
        let next = DIPReactionSummary.toggled(current: mine == .heart ? .heart : nil, chosen: .heart)
        if next == .heart {
            poppedHeart = item.id
            Task { try? await Task.sleep(for: .milliseconds(700)); if poppedHeart == item.id { poppedHeart = nil } }
        }
        react(item, kind: next)
    }

    private func react(_ item: DIPChatItem, kind: DIPReactionKind?) {
        guard let onReact else { return }
        DIPHaptics.commit()
        let target = item.reactionTarget
        pendingReactions[target] = .some(kind)
        Task { @MainActor in
            do { try await onReact(target, kind) }
            catch {
                // A later tap on the same item owns the pending state; an older failed write must not erase it.
                if pendingReactions[target] == .some(kind) { pendingReactions[target] = nil }
                DIPHaptics.failure()
                reactionError = (error as? DIPRepositoryError)?.memberMessage
                    ?? String(localized: "chat.error.reactionFailed", defaultValue: "Your reaction couldn’t be saved. Try again.", comment: "Error shown when a chat reaction could not be saved")
            }
        }
    }

    /// The member's own photo while it uploads (progress over the preview) or after it failed (retry / remove).
    private func draftRow(_ item: AlbumUploadQueue.Item) -> some View {
        DIPConversationBubble(
            authorName: "", timestamp: Date(), isOwn: true, showsAuthor: false, showsTimestamp: false, showsAvatar: false,
            accessibilityContent: draftLabel(item), identifier: "event.chat.upload.\(item.id)", avatar: { EmptyView() },
            content: {
                photoBubble(item.thumbnail.map(MediaReference.data) ?? .data(Data()))
                    .overlay(alignment: .bottomTrailing) {
                        switch item.state {
                        case .failed:
                            ZStack {
                                Color.black.opacity(0.45)
                                HStack(spacing: 12) {
                                    Button { uploads?.retry(item.id) } label: { draftCircle("arrow.clockwise") }
                                        .accessibilityLabel(String(localized: "chat.photo.retry", defaultValue: "Try again", comment: "Retry a failed chat photo upload"))
                                    Button { uploads?.remove(item.id) } label: { draftCircle("xmark") }
                                        .accessibilityLabel(String(localized: "chat.photo.remove", defaultValue: "Remove photo", comment: "Remove a failed chat photo upload"))
                                }
                            }
                            .clipShape(RoundedRectangle(cornerRadius: 20))
                        case .uploading(let value):
                            DraftProgressRing(value: value, reduceMotion: reduceMotion)
                        case .preparing, .waiting:
                            DraftProgressRing(value: nil, reduceMotion: reduceMotion)
                        case .done:
                            EmptyView()
                        }
                    }
            },
            reactions: { EmptyView() },
            actions: {
                if case .failed = item.state {
                    Button(String(localized: "chat.photo.retry", defaultValue: "Try again", comment: "Retry a failed chat photo upload")) { uploads?.retry(item.id) }
                    Button(String(localized: "chat.photo.remove", defaultValue: "Remove photo", comment: "Remove a failed chat photo upload")) { uploads?.remove(item.id) }
                }
            })
    }

    private func draftCircle(_ symbol: String) -> some View {
        Image(systemName: symbol).font(.system(size: 16, weight: .semibold)).foregroundStyle(DIPTokens.Color.textPrimary.swiftUIColor)
            .frame(width: 44, height: 44).background(.white, in: Circle())
    }

    private func draftLabel(_ item: AlbumUploadQueue.Item) -> String {
        switch item.state {
        case .failed(let message): String(localized: "chat.photo.failed", defaultValue: "Photo not sent. \(message)", comment: "VoiceOver label of a chat photo that failed to upload; %@ = the reason")
        case .uploading(let value): String(localized: "chat.photo.uploading", defaultValue: "Sending photo, \(Int(value * 100)) percent", comment: "VoiceOver label of a chat photo uploading; %lld = percent done")
        default: String(localized: "chat.photo.sending", defaultValue: "Sending photo", comment: "VoiceOver label of a chat photo being prepared")
        }
    }

    // MARK: Typing and new photos

    private var typingNames: [String] {
        DIPTypingText.active(typing, currentUserID: currentUserID, now: Date()).map(\.name)
    }

    @ViewBuilder private var typingRow: some View {
        // No timer while nobody else is typing; otherwise re-check only at each entry's expiry, so the row never
        // ticks while idle and a stale entry still disappears on time.
        let others = typing.filter { $0.userID != currentUserID }
        if !others.isEmpty {
        TimelineView(.explicit([Date.now] + others.map(\.expiresAt).filter { $0 > .now }.sorted())) { context in
            let names = DIPTypingText.active(typing, currentUserID: currentUserID, now: context.date).map(\.name)
            if !names.isEmpty {
                DIPTypingBubble(caption: Self.typingCaption(names))
                    .padding(.leading, 40)
                    .transition(.opacity)
                    .accessibilityIdentifier("event.chat.typing")
            }
        }
        }
    }

    static func typingCaption(_ names: [String]) -> String {
        let first = names.first.map { $0.split(separator: " ").first.map(String.init) ?? $0 } ?? ""
        switch names.count {
        case 1: return String(localized: "chat.typing.one", defaultValue: "\(first) is typing…", comment: "Typing indicator in the activity chat; %@ = first name")
        case 2:
            let second = names[1].split(separator: " ").first.map(String.init) ?? names[1]
            return String(localized: "chat.typing.two", defaultValue: "\(first) and \(second) are typing…", comment: "Typing indicator when two people type; %1$@ and %2$@ = first names")
        default: return String(localized: "chat.typing.many", defaultValue: "Several people are typing…", comment: "Typing indicator when three or more people type")
        }
    }

    /// Own upload progress and outcome, or others' new photos, floating above the composer.
    private var photoStatusPill: some View {
        let status = photoStatus
        let run = Set(uploadRun.ids)
        return DIPChatPhotoStatusPill(
            display: status,
            thumbnails: ChatUploadFixture.current?.thumbnails
                ?? queueItems.filter { run.contains($0.id) }.compactMap(\.thumbnail),
            onOpenAlbum: onOpenAlbum == nil ? nil : { openAlbum(from: status) },
            onRetry: { retryFailedUploads() })
    }

    /// Opening the album from the pill marks others' photos seen, or ends a finished run.
    private func openAlbum(from status: ChatPhotoStatus.Display) {
        if case .newPhotos = status { acknowledgePhotos() } else { uploadRun.reset() }
        onOpenAlbum?()
    }

    private func retryFailedUploads() {
        guard let uploads else { return }
        DIPHaptics.commit()
        for item in queueItems {
            if case .failed = item.state { uploads.retry(item.id) }
        }
    }

    // MARK: Composer

    private var composer: some View {
        HStack(alignment: .bottom, spacing: 10) {
            if uploads != nil, photoSelectionLimit > 0 {
                PhotosPicker(selection: $pickerItems, maxSelectionCount: min(photoSelectionLimit, 10), matching: .images) {
                    Image(systemName: "photo.on.rectangle.angled").font(.system(size: 19, weight: .semibold))
                        .foregroundStyle(.white)
                        .frame(width: 50, height: 50)
                        .background(DIPTokens.Color.actionPrimary.swiftUIColor, in: Circle())
                }
                .buttonStyle(DIPPressFeedbackStyle())
                .accessibilityLabel(String(localized: "chat.photo.add", defaultValue: "Add photos", comment: "Chat composer button: share photos from the library (they also go to the album)"))
                .accessibilityIdentifier("event.chat.addPhoto")
            }
            DIPMessageComposer(
                text: $draft, placeholder: String(localized: "chat.composer.placeholder", defaultValue: "Message", comment: "Placeholder of the activity chat message field"), isSending: isSending,
                errorMessage: sendError, identifierPrefix: "event.chat", maximumLength: Self.maximumLength, onSend: send,
                onFocusChange: { composerFocused = $0 }
            )
        }
        .onChange(of: draft) { _, _ in sendError = nil }
        .padding(.horizontal, 20).padding(.vertical, 12)
        .background(.bar)
        .background(GeometryReader { geometry in
            Color.clear.preference(key: ChatComposerHeight.self, value: geometry.size.height)
        })
    }

    private func importSelection(_ selection: [PhotosPickerItem]) {
        guard !selection.isEmpty, let uploads else { return }
        pickerItems = []
        DIPHaptics.commit()
        uploads.enqueue(eventID: eventID, loaders: selection.prefix(max(1, photoSelectionLimit)).map { item in
            { @Sendable in
                guard let data = try await item.loadTransferable(type: Data.self) else { throw AlbumImageProcessing.Failure.unreadable }
                return data
            }
        })
    }

    private func scrollToBottom(_ scroll: ScrollViewProxy) {
        withAnimation(DIPMotion.quick(reduceMotion: reduceMotion)) {
            scroll.scrollTo(Self.bottomAnchor, anchor: .bottom)
        }
    }

    private func send() {
        guard canSend else { return }
        let text = trimmedDraft
        let intent =
            retryIntent.flatMap { $0.text == text ? $0 : nil }
            ?? SendIntent(id: UUID().uuidString, text: text)
        retryIntent = intent
        sendError = nil
        isSending = true
        DIPHaptics.commit()
        Task { @MainActor in
            defer { isSending = false }
            do {
                try await onSend(intent.id, intent.text)
                // Only observation updates `messages`; a command acknowledgement clears the composer.
                if trimmedDraft == intent.text { draft = "" }
                retryIntent = nil
            } catch {
                if let message = (error as? DIPRepositoryError)?.memberMessage { sendError = message }
                else { sendError = String(localized: "chat.error.sendFailed", defaultValue: "Your message couldn’t be sent. Try again.", comment: "Error under the chat message field when sending failed") }
            }
        }
    }
}

/// Quiet progress on an uploading draft photo: a small ring in the corner (indeterminate while preparing).
private struct DraftProgressRing: View {
    let value: Double?
    let reduceMotion: Bool

    var body: some View {
        ZStack {
            Circle().stroke(.white.opacity(0.35), lineWidth: 2.5)
            if let value {
                Circle().trim(from: 0, to: max(0.04, min(1, value)))
                    .stroke(.white, style: StrokeStyle(lineWidth: 2.5, lineCap: .round))
                    .rotationEffect(.degrees(-90))
                    .animation(reduceMotion ? DIPMotion.quick(reduceMotion: true) : .smooth(duration: 0.4), value: value)
            } else {
                ProgressView().controlSize(.mini).tint(.white)
            }
        }
        .frame(width: 18, height: 18)
        .padding(5)
        .background(.black.opacity(0.3), in: Circle())
        .padding(10)
        .accessibilityHidden(true)
    }
}

/// The double-tap heart: grows in, holds, fades (opacity only with Reduce Motion).
private struct HeartPop: View {
    let reduceMotion: Bool
    var holds = false
    @State private var shown = false
    var body: some View {
        Image(systemName: "heart.fill")
            .font(.system(size: 54, weight: .bold))
            .foregroundStyle(DIPReactionChip.color(.heart))
            .shadow(color: .black.opacity(0.2), radius: 6, y: 2)
            .scaleEffect(reduceMotion ? 1 : (shown ? 1 : 0.4))
            .opacity(shown ? 1 : 0)
            .onAppear {
                withAnimation(reduceMotion ? .easeOut(duration: 0.12) : .spring(response: 0.28, dampingFraction: 0.6)) { shown = true }
                if !holds { withAnimation(.easeIn(duration: 0.2).delay(0.45)) { shown = false } }
            }
            .allowsHitTesting(false)
            .accessibilityHidden(true)
    }
}

extension DIPReactionKind {
    var chipKind: DIPReactionChip.Kind { self == .heart ? .heart : .thumbsUp }
    var symbol: String { self == .heart ? "heart.fill" : "hand.thumbsup.fill" }
    var outlineSymbol: String { self == .heart ? "heart" : "hand.thumbsup" }
    func actionTitle(given: Bool) -> String {
        switch (self, given) {
        case (.heart, false): String(localized: "chat.react.heart", defaultValue: "Heart", comment: "Chat menu and VoiceOver action: put a heart on a message or photo")
        case (.heart, true): String(localized: "chat.react.removeHeart", defaultValue: "Remove heart", comment: "Chat menu and VoiceOver action: take back the member's heart")
        case (.thumbsUp, false): String(localized: "chat.react.thumbsUp", defaultValue: "Thumbs up", comment: "Chat menu and VoiceOver action: put a thumbs up on a message or photo")
        case (.thumbsUp, true): String(localized: "chat.react.removeThumbsUp", defaultValue: "Remove thumbs up", comment: "Chat menu and VoiceOver action: take back the member's thumbs up")
        }
    }
}

private struct ChatBottomPosition: PreferenceKey {
    static let defaultValue: CGFloat = .infinity
    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) { value = nextValue() }
}

private struct ChatComposerHeight: PreferenceKey {
    static let defaultValue: CGFloat = 0
    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) { value = nextValue() }
}
