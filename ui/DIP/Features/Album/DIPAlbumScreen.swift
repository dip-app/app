import DIPCore
import DIPDesignSystem
import PhotosUI
import SwiftUI
import UIKit

/// Renders observed album records plus the member's in-flight upload drafts (optimistic thumbnails with
/// progress, failure and retry). Published photos come only from repository observation.
struct DIPAlbumScreen: View {
    let album: DIPAlbum
    let commentsByPhoto: [String: [DIPPhotoComment]]
    let currentUser: DIPProfile
    let onAddComment: (String, String, String) async throws -> Void
    let showsBottomBar: Bool
    @Binding private var isPickerPresented: Bool
    let onBack: () -> Void
    /// The photo open in the viewer (nil when closed), so the host can observe its comments.
    let onViewPhoto: ((String?) -> Void)?
    private let injectedUploads: AlbumUploadQueue?
    @State private var ownUploads: AlbumUploadQueue
    @State private var selectedItems: [PhotosPickerItem] = []
    @State private var viewedPhotoID: String?
    @State private var stepDirection = 1
    /// The photo a step is heading to before the viewer has switched to it (see `stepViewer`).
    @State private var steppingToID: String?
    /// Reads a photo's stored bytes (original resolution) through the signed-in session; nil in previews and fixtures.
    private let loadOriginal: (@MainActor (String) async throws -> Data)?
    @State private var saver = AlbumPhotoSaver()
    @State private var toast: String?
    @State private var toastTask: Task<Void, Never>?
    @State private var showsPermissionAlert = false
    /// Hearts on photos share the chat's reactions (`chatReactions`, target photo); nil hides the heart (not a participant).
    private let reactions: [DIPReaction]
    private let onReact: ((DIPReactionTarget, DIPReactionKind?) async throws -> Void)?
    @State private var pendingHearts: [String: Bool] = [:]
    @Environment(\.openURL) private var openURL
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    init(
        album: DIPAlbum,
        commentsByPhoto: [String: [DIPPhotoComment]],
        currentUser: DIPProfile,
        showsBottomBar: Bool = true,
        initialPhotoID: String? = nil,
        isPickerPresented: Binding<Bool> = .constant(false),
        uploads: AlbumUploadQueue? = nil,
        onBack: @escaping () -> Void,
        onAddPhotos: @escaping ([PhotoUpload]) async throws -> Void,
        onAddComment: @escaping (String, String, String) async throws -> Void,
        onViewPhoto: ((String?) -> Void)? = nil,
        loadOriginal: (@MainActor (String) async throws -> Data)? = nil,
        reactions: [DIPReaction] = [],
        onReact: ((DIPReactionTarget, DIPReactionKind?) async throws -> Void)? = nil
    ) {
        self.album = album
        self.reactions = reactions
        self.onReact = onReact
        self.loadOriginal = loadOriginal
        _viewedPhotoID = State(initialValue: initialPhotoID)
        self.commentsByPhoto = commentsByPhoto
        self.currentUser = currentUser
        self.onAddComment = onAddComment
        self.showsBottomBar = showsBottomBar
        _isPickerPresented = isPickerPresented
        self.onBack = onBack
        self.onViewPhoto = onViewPhoto
        injectedUploads = uploads
        // Hosts without a shared queue (standalone previews) send each photo through `onAddPhotos`.
        _ownUploads = State(initialValue: AlbumUploadQueue(send: { _, photo, progress in
            try await onAddPhotos([photo])
            progress(1)
            return photo.id
        }))
    }

    private var uploads: AlbumUploadQueue { injectedUploads ?? ownUploads }
    private var drafts: [AlbumUploadQueue.Item] { uploads.items(for: album.eventID) }

    /// How many more photos the picker may offer (the source's limit minus drafts not yet published).
    private var selectionLimit: Int {
        guard album.canAddPhotos else { return 0 }
        guard let remaining = album.remainingUploads else { return 12 }
        return max(0, remaining - uploads.reservedCount(for: album.eventID))
    }

    @Environment(\.dipDuoOpen) private var duoOpen
    @Environment(\.dipTopInset) private var topInset

    var body: some View {
        GeometryReader { geometry in
            let width = geometry.size.width - 40
            ZStack(alignment: .top) {
                DIPTokens.Color.surfaceDefault.swiftUIColor
                VStack(spacing: 0) {
                    header
                        .padding(.horizontal, 20).padding(.top, topInset).padding(.bottom, 10)
                    ScrollView {
                        VStack(spacing: 9) {
                            if !drafts.isEmpty { uploadStrip }
                            content(width: width)
                        }
                        .padding(.horizontal, 20).padding(.bottom, 100)
                        // The skeleton cross-fades into the photos (or the empty state) instead of a hard cut.
                        .animation(DIPMotion.reveal(reduceMotion: reduceMotion), value: album.isLoaded)
                    }
                    .scrollIndicators(.hidden).dipTopEdgeFade()
                }
                .padding(.bottom, 22)
                if showsBottomBar && album.canAddPhotos {
                    PhotosPicker(selection: $selectedItems, maxSelectionCount: max(1, selectionLimit), matching: .images) {
                        Text(selectionLimit > 0 ? String(localized: "event.bar.addPhotos", defaultValue: "Add Photos", comment: "Bottom action bar button on an activity screen: opens the photo picker") : String(localized: "event.bar.photoLimit", defaultValue: "Photo limit reached", comment: "Bottom action bar button on an activity screen: member used all their photo uploads"))
                            .font(DIPReferenceAssets.font("Figtree-Regular", size: 24))
                            .foregroundStyle(.white)
                            .frame(maxWidth: .infinity).frame(height: 80)
                            .background(DIPTokens.Color.navigationBackground.swiftUIColor, in: Capsule())
                            .contentShape(Capsule())
                    }
                    .buttonStyle(DIPPressFeedbackStyle())
                    .disabled(selectionLimit == 0)
                    .accessibilityIdentifier("album.add-photos")
                    .padding(.horizontal, 20)
                    .position(x: geometry.size.width / 2, y: geometry.size.height - 61)
                }
            }
            .clipped()
        }
        .ignoresSafeArea()
        .preferredColorScheme(.light)
        .accessibilityElement(children: .contain)
        .photosPicker(
            isPresented: Binding(get: { isPickerPresented && selectionLimit > 0 }, set: { isPickerPresented = $0 }),
            selection: $selectedItems, maxSelectionCount: max(1, selectionLimit), matching: .images
        )
        // Presented by a flag (not by item) so stepping to the next photo updates the viewer in place.
        .dipCover(isPresented: Binding(get: { viewedPhoto != nil }, set: { if !$0 { viewedPhotoID = nil } }), open: duoOpen) {
            if let photo = viewedPhoto { photoViewer(photo) }
        }
        .overlay(alignment: .bottom) {
            if let toast {
                Text(toast)
                    .font(DIPReferenceAssets.font("Inter-Regular", size: 14, relativeTo: .body)).foregroundStyle(.white)
                    .multilineTextAlignment(.center).padding(.horizontal, 20).padding(.vertical, 12).frame(minHeight: 44)
                    .background(DIPTokens.Color.navigationBackground.swiftUIColor, in: Capsule())
                    .padding(.horizontal, 20)
                    // 24 pt above the Add Photos pill (80 pt tall, 21 pt from the bottom), so it never covers photos.
                    .padding(.bottom, 125)
                    .transition(reduceMotion ? .opacity : .opacity.combined(with: .move(edge: .bottom)))
                    .accessibilityIdentifier("album.toast")
            }
        }
        .alert("Allow saving photos", isPresented: $showsPermissionAlert) {
            Button("Open Settings") { if let url = URL(string: UIApplication.openSettingsURLString) { openURL(url) } }
            Button("Not Now", role: .cancel) {}
        } message: {
            Text("DIP needs permission to add photos to your library. You can turn it on in Settings.")
        }
        .onChange(of: saver.isSavingAll) { _, saving in if !saving { finishSaveAll() } }
        .onChange(of: selectedItems) { _, items in importSelection(items) }
        .onChange(of: album.photos.map(\.id), initial: true) { _, ids in
            uploads.reconcile(eventID: album.eventID, publishedPhotoIDs: Set(ids))
        }
        // Not onDisappear: presenting the full-screen viewer itself makes this page disappear.
        .onChange(of: viewedPhotoID, initial: true) { _, id in
            if id == nil { steppingToID = nil }
            onViewPhoto?(id)
        }
        .onAppear { if injectedUploads == nil { ownUploads.onRunFinished = Self.feelRun } }
    }

    /// Finished uploads are felt: success when every photo landed, failure when any did not.
    static func feelRun(succeeded: Int, failed: Int) {
        if failed > 0 { DIPHaptics.failure() } else if succeeded > 0 { DIPHaptics.success() }
        if let message = runAnnouncement(succeeded: succeeded, failed: failed) {
            UIAccessibility.post(notification: .announcement, argument: message)
        }
    }

    /// Spoken result of a finished upload run (VoiceOver users otherwise miss the strip changing). Nil when nothing ran.
    nonisolated static func runAnnouncement(succeeded: Int, failed: Int) -> String? {
        switch (succeeded, failed) {
        case (0, 0): return nil
        case (let ok, 0): return String(localized: "album.upload.announce.added", defaultValue: "\(ok) photos added", comment: "VoiceOver announcement after photos finished uploading; %lld = photos added")
        case (0, let bad): return String(localized: "album.upload.announce.failed", defaultValue: "\(bad) photos couldn’t be added. Retry is available.", comment: "VoiceOver announcement when photos failed to upload; %lld = photos that failed")
        case (let ok, let bad): return String(localized: "album.upload.announce.mixed", defaultValue: "\(ok) added, \(bad) couldn’t be added. Retry is available.", comment: "VoiceOver announcement when some photos uploaded and some failed; first %lld = added, second %lld = failed")
        }
    }

    @ViewBuilder private func content(width: CGFloat) -> some View {
        if !album.isLoaded {
            DIPPageSkeleton(.grid, horizontalInset: 0, label: Text("Loading photos", comment: "VoiceOver label while album photos load"))
                .accessibilityIdentifier("album.loading")
                .transition(DIPMotion.revealTransition)
        } else if album.photos.isEmpty {
            // A load error is shown even while drafts are listed above; the plain empty state is not.
            // Centered in the space above the Add Photos bar, not pinned to the top of a blank page.
            if drafts.isEmpty || album.loadError != nil {
                emptyState
                    .containerRelativeFrame(.vertical, alignment: .center) { height, _ in max(0, height - 120) }
                    .transition(DIPMotion.revealTransition)
            }
        } else {
            mosaic(width: width)
            if album.photos.count > 12 {
                // Beyond the first mosaic the rows are built as they scroll in (same 9 pt rhythm as before).
                LazyVStack(spacing: 9) {
                    ForEach(12..<album.photos.count, id: \.self) { index in
                        photoButton(album.photos[index], index: index, width: width, height: 246)
                    }
                }
            }
        }
    }

    /// Shared empty-state format. The invitation to add appears only when this member may upload.
    @ViewBuilder private var emptyState: some View {
        if let error = album.loadError {
            DIPEmptyState(screen: "album-error", title: String(localized: "album.error.title", defaultValue: "Couldn’t load photos", comment: "Album error state title when the photos could not be loaded"), message: error, tone: .failure)
        } else if album.canAddPhotos && selectionLimit > 0 {
            // The solid Add Photos pill below is the single add action (no second button in the card).
            DIPEmptyState(screen: "album", title: String(localized: "album.empty.title", defaultValue: "No photos yet", comment: "Album empty state title"), message: String(localized: "album.empty.message.canAdd", defaultValue: "Be the first to add one.", comment: "Album empty state message for a member who can add photos"))
        } else {
            DIPEmptyState(screen: "album", title: String(localized: "album.empty.title", defaultValue: "No photos yet", comment: "Album empty state title"), message: String(localized: "album.empty.message", defaultValue: "Photos from this event will show up here.", comment: "Album empty state message for a member who cannot add photos"))
        }
    }

    /// The event's share link (the title travels as the message); the public site when no link can be built.
    private var shareItem: URL { DIPShareLink.url(forEventID: album.eventID) ?? DIPShareLink.baseURL }

    private var viewedPhoto: DIPPhoto? { album.photos.first { $0.id == viewedPhotoID } }

    /// Moves the viewer to the previous (-1) or next (+1) photo; stops at either end. Navigation, so no haptic.
    /// The direction is published first so the outgoing photo's transition is built for it, then the photo changes.
    private func stepViewer(_ offset: Int) {
        // The target is tracked synchronously: a second tap before the first change lands steps from the first
        // target, so rapid taps never skip or repeat a photo.
        guard let base = steppingToID ?? viewedPhotoID, let current = album.photos.firstIndex(where: { $0.id == base }) else { return }
        let target = current + offset
        guard album.photos.indices.contains(target) else { return }
        let id = album.photos[target].id
        stepDirection = offset
        steppingToID = id
        DispatchQueue.main.async {
            withAnimation(reduceMotion ? .easeInOut(duration: 0.2) : .spring(response: 0.35, dampingFraction: 0.86)) { viewedPhotoID = id }
            if steppingToID == id { steppingToID = nil }
        }
    }

    private var header: some View {
        HStack {
            Button(action: onBack) {
                DIPReferenceAssets.image("album_BackButton")
                    .resizable().frame(width: 50, height: 50)
                    .contentShape(Circle())
            }
            .accessibilityLabel("Back")
            .accessibilityIdentifier("album.back")
            Spacer(minLength: 0)
            if album.isLoaded, !album.photos.isEmpty { saveAllControl }
            ShareLink(item: shareItem, message: Text(album.title)) {
                DIPReferenceAssets.image("album_HeroiconsMiniLink")
                    .resizable().frame(width: 20, height: 20)
                    .frame(width: 50, height: 50)
                    .background(.white, in: Circle())
                    .overlay(
                        Circle().strokeBorder(
                            Color(.sRGB, red: 124.0 / 255, green: 136.0 / 255, blue: 250.0 / 255, opacity: 1),
                            lineWidth: 2)
                    )
                    .contentShape(Circle())
            }
            .accessibilityLabel("Share album")
            .accessibilityIdentifier("album.share")
        }
        .buttonStyle(DIPIconPressStyle())
        .frame(height: 50)
    }

    // MARK: Save to Photos

    /// Solid ink pill (pressable): "Save" (every photo), or live progress with a cancel control while a run is going.
    @ViewBuilder private var saveAllControl: some View {
        if let progress = saver.progress {
            HStack(spacing: 4) {
                Text(progress.label)
                    .font(DIPReferenceAssets.font("Inter-Regular", size: 14, relativeTo: .body)).foregroundStyle(.white)
                    .monospacedDigit().lineLimit(1).minimumScaleFactor(0.8)
                    .padding(.leading, 16)
                    .accessibilityIdentifier("album.save-all.progress")
                Button { saver.cancelAll() } label: {
                    Image(systemName: "xmark").font(.system(size: 13, weight: .bold)).foregroundStyle(.white)
                        .frame(width: 44, height: 44).contentShape(Rectangle())
                }
                .buttonStyle(DIPPressFeedbackStyle())
                .accessibilityLabel("Cancel saving")
                .accessibilityIdentifier("album.save-all.cancel")
            }
            .frame(height: 50)
            .background(DIPTokens.Color.navigationBackground.swiftUIColor, in: Capsule())
            .padding(.trailing, 8)
        } else {
            Button(action: startSaveAll) {
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Image(systemName: "square.and.arrow.down").font(.system(size: 15, weight: .medium))
                        .alignmentGuide(.firstTextBaseline) { $0[.bottom] - 3 }
                    Text("Save").font(DIPReferenceAssets.font("Inter-Regular", size: 14, relativeTo: .body)).lineLimit(1)
                }
                .foregroundStyle(.white)
                .padding(.horizontal, 16).frame(minWidth: 44, minHeight: 50)
                .background(DIPTokens.Color.navigationBackground.swiftUIColor, in: Capsule())
                .contentShape(Capsule())
            }
            .buttonStyle(DIPPressFeedbackStyle())
            .padding(.trailing, 8)
            .accessibilityLabel("Save all photos")
            .accessibilityHint("Saves every photo in this album to your Photos library")
            .accessibilityIdentifier("album.save-all")
        }
    }

    private func originalLoader(_ photo: DIPPhoto) -> @MainActor (String) async throws -> Data {
        { photoID in
            // Review builds can slow the fixtures down so the progress state can be inspected (`--slow-photo-save`).
            if MockLaunch.Flags.contains("--slow-photo-save") { try await Task.sleep(for: .milliseconds(800)) }
            if let loadOriginal { return try await loadOriginal(photoID) }
            return try await AlbumPhotoSaver.fallbackData(for: photo)
        }
    }

    private func startSaveAll() {
        let photos = Dictionary(album.photos.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
        saver.saveAll(eventID: album.eventID, photoIDs: album.photos.map(\.id)) { id in
            guard let photo = photos[id] else { throw DIPRepositoryError.notFound("Missing photo") }
            return try await originalLoader(photo)(id)
        }
    }

    private func finishSaveAll() {
        if saver.lastRunDenied { DIPHaptics.failure(); showsPermissionAlert = true; saver.clearRunResult(); return }
        guard let summary = saver.lastRunSummary else { return }
        let succeeded = saver.lastRunSucceeded
        saver.clearRunResult()
        if succeeded { DIPHaptics.success() } else { DIPHaptics.failure() }
        show(toast: summary)
    }

    private func show(toast message: String) {
        toastTask?.cancel()
        withAnimation(DIPMotion.toastIn(reduceMotion: reduceMotion)) { toast = message }
        UIAccessibility.post(notification: .announcement, argument: message)
        toastTask = Task {
            try? await Task.sleep(for: .seconds(3))
            guard !Task.isCancelled else { return }
            withAnimation(DIPMotion.toastOut(reduceMotion: reduceMotion)) { toast = nil }
        }
    }

    // MARK: Upload drafts

    private var uploadStrip: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 10) {
                Text(uploadStatus)
                    .font(DIPReferenceAssets.font("Inter-Regular", size: 14, relativeTo: .subheadline))
                    .foregroundStyle(DIPTokens.Color.textPrimary.swiftUIColor.opacity(0.72))
                    .accessibilityIdentifier("album.upload.status")
                Spacer(minLength: 0)
                if retryableFailures.count > 1 {
                    Button { retryableFailures.forEach { uploads.retry($0.id) } } label: {
                        // The whole pill (plus 6 pt above and below, 44 pt in all) is the tap target.
                        Text("Retry all")
                            .font(DIPReferenceAssets.font("Inter-Regular", size: 13, relativeTo: .footnote))
                            .foregroundStyle(DIPTokens.Color.textInverse.swiftUIColor)
                            .padding(.horizontal, 14).frame(minHeight: 32)
                            .background(DIPTokens.Color.navigationBackground.swiftUIColor, in: Capsule())
                            .dipHitSlop(vertical: 6)
                    }
                    .buttonStyle(DIPPressFeedbackStyle())
                        .accessibilityIdentifier("album.upload.retry-all")
                }
            }
            ScrollView(.horizontal) {
                HStack(spacing: 10) {
                    ForEach(Array(drafts.enumerated()), id: \.element.id) { index, item in
                        uploadTile(item, index: index)
                    }
                }
            }
            .scrollIndicators(.hidden)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.bottom, 6)
        // Finished drafts fade out instead of making the strip jump.
        .animation(reduceMotion ? nil : .easeOut(duration: 0.3), value: drafts.map(\.id))
    }

    private var retryableFailures: [AlbumUploadQueue.Item] {
        drafts.filter { if case .failed = $0.state { $0.upload != nil } else { false } }
    }

    /// Counts every state shown in the strip, e.g. "2 couldn’t be added · 1 uploading".
    private var uploadStatus: String {
        let pending = uploads.pendingCount(for: album.eventID)
        let failed = uploads.failedCount(for: album.eventID)
        var parts: [String] = []
        if failed > 0 { parts.append(String(localized: "album.upload.status.failed", defaultValue: "\(failed) couldn’t be added", comment: "Upload strip status segment; %lld = photos that failed")) }
        if pending > 0 { parts.append(String(localized: "album.upload.status.pending", defaultValue: "\(pending) uploading", comment: "Upload strip status segment; %lld = photos uploading")) }
        return parts.isEmpty ? String(localized: "album.upload.status.done", defaultValue: "Photos added", comment: "Upload strip status when every upload finished") : parts.joined(separator: " · ")
    }

    /// One draft: thumbnail with a status scrim; a failed draft carries its own Retry and remove controls.
    private func uploadTile(_ item: AlbumUploadQueue.Item, index: Int) -> some View {
        let side: CGFloat = 104
        return ZStack {
            Group {
                if let thumbnail = item.thumbnail { DIPMedia(.data(thumbnail)).resizable().scaledToFill() }
                else { DIPTokens.Color.surfaceMuted.swiftUIColor }
            }
            .frame(width: side, height: side)
            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
            tileOverlay(item)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(tileLabel(item))
                .accessibilityIdentifier("album.upload.\(index)")
        }
        .frame(width: side, height: side)
        .overlay(alignment: .bottom) {
            if case .failed(let message) = item.state, item.upload != nil {
                Button { uploads.retry(item.id) } label: {
                    Text("Retry")
                        .font(DIPReferenceAssets.font("Inter-Regular", size: 13, relativeTo: .footnote))
                        .foregroundStyle(DIPTokens.Color.textInverse.swiftUIColor)
                        .padding(.horizontal, 14).frame(height: 28)
                        .background(DIPTokens.Color.navigationBackground.swiftUIColor, in: Capsule())
                        // 44 pt tap target without growing the label, so the pressed capsule matches the pill.
                        .dipHitSlop(vertical: 8)
                }
                    .buttonStyle(DIPPressFeedbackStyle())
                    .padding(.bottom, 8)
                    .accessibilityHint(message)
                    .accessibilityIdentifier("album.upload.retry.\(index)")
            }
        }
        .overlay(alignment: .topTrailing) {
            if case .failed = item.state {
                Button { uploads.remove(item.id) } label: {
                    Image(systemName: "xmark").font(.system(size: 11, weight: .bold))
                        .foregroundStyle(DIPTokens.Color.textInverse.swiftUIColor)
                        .frame(width: 24, height: 24)
                        .background(DIPTokens.Color.navigationBackground.swiftUIColor.opacity(0.85), in: Circle())
                        .frame(width: 44, height: 44)
                        .contentShape(Rectangle())
                }
                // Icon press (scale), not a 44 pt capsule wash around the 24 pt badge.
                .buttonStyle(DIPIconPressStyle())
                .offset(x: 8, y: -8)
                .accessibilityLabel("Remove photo")
                .accessibilityIdentifier("album.upload.remove.\(index)")
            }
        }
        .padding(.top, 8)
    }

    @ViewBuilder private func tileOverlay(_ item: AlbumUploadQueue.Item) -> some View {
        let shape = RoundedRectangle(cornerRadius: 16, style: .continuous)
        ZStack {
            switch item.state {
            case .preparing, .waiting:
                shape.fill(DIPTokens.Color.navigationBackground.swiftUIColor.opacity(0.35))
                ProgressView().tint(.white)
            case .uploading(let value):
                shape.fill(DIPTokens.Color.navigationBackground.swiftUIColor.opacity(0.35))
                Circle().stroke(.white.opacity(0.35), lineWidth: 3).frame(width: 28, height: 28)
                Circle().trim(from: 0, to: max(0.02, value))
                    .stroke(.white, style: StrokeStyle(lineWidth: 3, lineCap: .round))
                    .rotationEffect(.degrees(-90)).frame(width: 28, height: 28)
                    .animation(.linear(duration: 0.2), value: value)
            case .failed:
                // A light wash keeps the photo recognizable without tinting it (a dark scrim over warm photos read
                // as maroon); the error red marks the state and the ink Retry below stays the one action.
                shape.fill(DIPTokens.Color.surfaceDefault.swiftUIColor.opacity(0.72))
                shape.strokeBorder(DIPTokens.Color.textError.swiftUIColor.opacity(0.5), lineWidth: 1.5)
                Image(systemName: "exclamationmark.circle.fill").font(.system(size: 26))
                    .symbolRenderingMode(.palette)
                    .foregroundStyle(DIPTokens.Color.textInverse.swiftUIColor, DIPTokens.Color.textError.swiftUIColor)
                    .offset(y: -10)
            case .done:
                shape.fill(DIPTokens.Color.navigationBackground.swiftUIColor.opacity(0.35))
                Image(systemName: "checkmark.circle.fill").font(.system(size: 28)).foregroundStyle(.white)
            }
        }
    }

    private func tileLabel(_ item: AlbumUploadQueue.Item) -> String {
        switch item.state {
        case .preparing, .waiting: String(localized: "album.upload.tile.waiting", defaultValue: "Photo waiting to upload", comment: "VoiceOver label of an upload tile that is waiting")
        case .uploading(let value): String(localized: "album.upload.tile.uploading", defaultValue: "Uploading photo, \(Int(value * 100)) percent", comment: "VoiceOver label of an upload tile; %lld = percent done")
        case .failed(let message): String(localized: "album.upload.tile.failed", defaultValue: "Photo not added. \(message)", comment: "VoiceOver label of a failed upload tile; %@ = the reason")
        case .done: String(localized: "album.upload.tile.done", defaultValue: "Photo added", comment: "VoiceOver label of an upload tile that finished")
        }
    }

    private func importSelection(_ items: [PhotosPickerItem]) {
        guard !items.isEmpty else { return }
        selectedItems = []
        let accepted = Array(items.prefix(max(0, selectionLimit)))
        guard !accepted.isEmpty else { return }
        uploads.enqueue(eventID: album.eventID, loaders: accepted.map { item in
            { @Sendable in
                guard let data = try await item.loadTransferable(type: Data.self) else {
                    throw AlbumImageProcessing.Failure.unreadable
                }
                return data
            }
        })
    }

    // MARK: Grid

    private func mosaic(width: CGFloat) -> some View {
        let large = (width - 10) * 237 / 352
        let small = width - 10 - large
        return VStack(spacing: 9) {
            HStack(spacing: 10) {
                photo(at: 0, width: large, height: large)
                VStack(spacing: 10) {
                    photo(at: 1, width: small, height: small)
                    photo(at: 2, width: small, height: small)
                }
                .frame(width: small, alignment: .leading)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .frame(height: small * 2 + 10)
            if album.photos.count > 3 {
                HStack(spacing: 10) {
                    photo(at: 3, width: width * 69 / 362, height: 114)
                    photo(at: 4, width: width - width * 143 / 362 - 20, height: 112)
                    photo(at: 5, width: width * 74 / 362, height: 114)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .frame(height: 114)
            }
            if album.photos.count > 6 {
                HStack(spacing: 10) {
                    VStack(spacing: 10) {
                        photo(at: 6, width: small, height: small)
                        photo(at: 7, width: small, height: small)
                    }
                    .frame(width: small, alignment: .leading)
                    photo(at: 8, width: large, height: large)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .frame(height: small * 2 + 10)
            }
            if album.photos.count > 9 {
                HStack(spacing: 10) {
                    ForEach(9..<min(12, album.photos.count), id: \.self) { index in
                        photo(at: index, width: (width - 20) / 3, height: (width - 20) / 3)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }

    @ViewBuilder
    private func photo(at index: Int, width: CGFloat, height: CGFloat) -> some View {
        if album.photos.indices.contains(index) {
            photoButton(album.photos[index], index: index, width: width, height: height)
        }
    }

    private func photoButton(_ photo: DIPPhoto, index: Int, width: CGFloat, height: CGFloat) -> some View {
        Button {
            viewedPhotoID = photo.id
        } label: {
            DIPMedia(photo.image).resizable()
                .scaledToFill()
                .frame(width: width, height: height)
                .clipShape(RoundedRectangle(cornerRadius: 20))
                .overlay(alignment: .topLeading) {
                    if let attribution = photo.attribution {
                        let badgeWidth = min(index == 0 ? 111.5 : 113.5, max(0, width - 13))
                        HStack(spacing: 8.04) {
                            DIPMedia(attribution.avatar).resizable().frame(width: 22, height: 22)
                            Text(attribution.name)
                                .font(DIPReferenceAssets.font("Figtree-Regular", size: 10.435))
                                .foregroundStyle(.black)
                                .lineLimit(1)
                        }
                        .padding(.leading, 5).padding(.trailing, 10)
                        .frame(width: badgeWidth, height: 30, alignment: .leading)
                        .background(.white, in: Capsule())
                        .offset(x: max(0, width - badgeWidth - 6.5), y: height - 36.5)
                    }
                }
                .contentShape(RoundedRectangle(cornerRadius: 20))
        }
        .buttonStyle(DIPCardPressStyle())
        .accessibilityLabel(
            photo.attribution.map { String(localized: "album.photo.accessibility.by", defaultValue: "Open photo by \($0.name)", comment: "VoiceOver label of an album photo; %@ = name of the member who took it") }
                ?? String(localized: "album.photo.accessibility.index", defaultValue: "Open album photo \(index + 1)", comment: "VoiceOver label of an album photo; %lld = position in the album")
        )
        .accessibilityIdentifier("album.photo.\(index)")
        // The heart is its own button beside the tile's, so the tile keeps its label and the heart its own.
        .overlay(alignment: .topTrailing) { tileHeart(photo, compact: width < 90) }
        .id(photo.id)
    }

    // MARK: Hearts

    private func heartState(_ photo: DIPPhoto) -> (count: Int, mine: Bool) {
        let summary = DIPReactionSummary(target: .photo(photo.id), reactions: reactions, currentUserID: currentUser.id)
        let serverMine = summary.mine == .heart
        let count = summary.entries.first { $0.kind == .heart }?.count ?? 0
        guard let pending = pendingHearts[photo.id], pending != serverMine else { return (count, serverMine) }
        return (max(0, count + (pending ? 1 : -1)), pending)
    }

    /// A solid (pressable) heart on each tile: tap to give or take back your heart; the count shows from 1.
    /// Shares the chat's reactions, so a heart here is the same heart under the photo in the chat.
    @ViewBuilder private func tileHeart(_ photo: DIPPhoto, compact: Bool) -> some View {
        if let onReact {
            let state = heartState(photo)
            Button {
                let next = !state.mine
                DIPHaptics.commit()
                withAnimation(reduceMotion ? .easeOut(duration: 0.12) : .spring(response: 0.3, dampingFraction: 0.6)) { pendingHearts[photo.id] = next }
                Task {
                    let current = DIPReactionSummary(target: .photo(photo.id), reactions: reactions, currentUserID: currentUser.id).mine
                    do { try await onReact(.photo(photo.id), next ? .heart : (current == .heart ? nil : current)) }
                    catch {
                        pendingHearts[photo.id] = nil
                        DIPHaptics.failure()
                        show(toast: (error as? DIPRepositoryError)?.memberMessage ?? String(localized: "chat.error.reactionFailed", defaultValue: "Your reaction couldn’t be saved. Try again.", comment: "Error shown when a chat reaction could not be saved"))
                    }
                }
            } label: {
                HStack(spacing: 4) {
                    Image(systemName: state.mine ? "heart.fill" : "heart")
                        .font(.system(size: 13, weight: .bold))
                        .foregroundStyle(state.mine ? Color(red: 1, green: 0.27, blue: 0.47) : DIPTokens.Color.textPrimary.swiftUIColor)
                        .contentTransition(.symbolEffect(.replace))
                        .scaleEffect(state.mine && !reduceMotion ? 1.08 : 1)
                    if state.count > 0 && !compact {
                        Text(verbatim: "\(state.count)")
                            .font(DIPReferenceAssets.font("Figtree-Bold", size: 12))
                            .foregroundStyle(DIPTokens.Color.textPrimary.swiftUIColor)
                            .contentTransition(.numericText(value: Double(state.count)))
                    }
                }
                .padding(.horizontal, 9).frame(minWidth: 30, minHeight: 30)
                .background(.white, in: Capsule())
                .shadow(color: .black.opacity(0.15), radius: 4, y: 1)
                .frame(minWidth: 44, minHeight: 44)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .padding(2)
            .accessibilityLabel(state.mine
                ? String(localized: "album.heart.remove", defaultValue: "Remove heart", comment: "VoiceOver label of the heart button on an album photo the member already hearted")
                : String(localized: "album.heart.add", defaultValue: "Heart", comment: "VoiceOver label of the heart button on an album photo"))
            .accessibilityValue(String(localized: "album.heart.count", defaultValue: "\(state.count) hearts", comment: "VoiceOver value of the album photo heart button; %lld = number of hearts"))
            .accessibilityIdentifier("album.photo.\(photo.id).heart")
            .onChange(of: reactions) { _, _ in pendingHearts[photo.id] = nil }
        }
    }

    private func photoViewer(_ photo: DIPPhoto) -> some View {
        let index = album.photos.firstIndex { $0.id == photo.id } ?? 0
        return DIPPhotoCommentsScreen(
            photo: photo, comments: commentsByPhoto[photo.id] ?? [],
            currentUser: currentUser, onClose: { viewedPhotoID = nil },
            onAddComment: onAddComment,
            position: album.photos.count > 1 ? (index + 1, album.photos.count) : nil,
            onStep: stepViewer, direction: stepDirection,
            saver: saver, eventID: album.eventID, loadOriginal: originalLoader(photo)
        )
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("photo.viewer.\(photo.id)")
        .presentationBackground(.clear)
    }
}
