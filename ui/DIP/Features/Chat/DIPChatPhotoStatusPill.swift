import DIPDesignSystem
import SwiftUI

/// What the floating photo status above the chat composer shows: the member's own upload run (progress, then its
/// outcome) or, when nothing of theirs is uploading, photos other people added since the chat opened.
enum ChatPhotoStatus {
    /// One photo of an upload run, as the pill counts it.
    enum ItemState: Equatable {
        /// Preparing or waiting (0) or uploading (0...1).
        case pending(Double)
        case sent
        case failed

        init(_ state: AlbumUploadQueue.State) {
            switch state {
            case .preparing, .waiting: self = .pending(0)
            case .uploading(let value): self = .pending(min(1, max(0, value)))
            case .done: self = .sent
            case .failed: self = .failed
            }
        }

        var isPending: Bool { if case .pending = self { true } else { false } }
    }

    enum Display: Equatable {
        case hidden
        /// `progress` is the run's combined progress: a sent photo counts 1, an uploading one its fraction.
        case uploading(total: Int, sent: Int, progress: Double)
        case finished(total: Int)
        case partial(total: Int, sent: Int, failed: Int)
        case newPhotos(count: Int)
    }

    /// Own uploads win over others' new photos. A run with work left shows progress; a settled run shows its outcome.
    static func display(run: [ItemState], newPhotoCount: Int) -> Display {
        if !run.isEmpty {
            let sent = run.filter { $0 == .sent }.count
            let failed = run.filter { $0 == .failed }.count
            if run.contains(where: \.isPending) {
                let done = run.reduce(0.0) { sum, item in
                    switch item {
                    case .sent: sum + 1
                    case .pending(let value): sum + value
                    case .failed: sum
                    }
                }
                return .uploading(total: run.count, sent: sent, progress: min(1, done / Double(run.count)))
            }
            return failed > 0 ? .partial(total: run.count, sent: sent, failed: failed) : .finished(total: run.count)
        }
        return newPhotoCount > 0 ? .newPhotos(count: newPhotoCount) : .hidden
    }
}

/// The member's current upload run: every photo added since the queue was last idle, kept after it leaves the
/// queue (a finished draft is removed shortly after it lands in the album) so "K of N sent" stays stable.
struct ChatUploadRun: Equatable {
    private(set) var ids: [String] = []
    private(set) var states: [String: ChatPhotoStatus.ItemState] = [:]

    var items: [ChatPhotoStatus.ItemState] { ids.compactMap { states[$0] } }
    /// Settled with every photo sent: the success state shows, then the run is cleared.
    var isComplete: Bool { !ids.isEmpty && items.allSatisfy { $0 == .sent } }

    /// Applies the queue's current drafts for the event, in queue order.
    mutating func update(queue: [(id: String, state: ChatPhotoStatus.ItemState)]) {
        let known = Set(ids)
        let added = queue.filter { !known.contains($0.id) && $0.state != .sent }
        // A run that has settled with nothing left to retry ends; new picks then start a fresh run.
        if !added.isEmpty, !items.contains(where: { $0.isPending || $0 == .failed }) {
            ids = []; states = [:]
        }
        let current = Dictionary(queue.map { ($0.id, $0.state) }, uniquingKeysWith: { _, last in last })
        for id in ids where current[id] == nil {
            // Gone from the queue: a failed draft was removed by the member; anything else was published.
            if states[id] == .failed { states[id] = nil } else { states[id] = .sent }
        }
        ids.removeAll { states[$0] == nil }
        for entry in queue {
            if states[entry.id] != nil { states[entry.id] = entry.state }
        }
        for entry in added where states[entry.id] == nil {
            ids.append(entry.id); states[entry.id] = entry.state
        }
    }

    mutating func reset() { ids = []; states = [:] }
}

/// Floating status above the activity chat composer, styled like the app's white cards.
struct DIPChatPhotoStatusPill: View {
    let display: ChatPhotoStatus.Display
    /// Local previews of the run's photos, most recent last; up to three are stacked.
    var thumbnails: [Data] = []
    /// Opens the album (success and new photos); nil makes those states plain status.
    var onOpenAlbum: (() -> Void)?
    var onRetry: (() -> Void)?

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        switch display {
        case .hidden:
            EmptyView()
        case .uploading(let total, let sent, let progress):
            uploading(total: total, sent: sent, progress: progress)
        case .finished(let total):
            tappable(label: Self.finishedTitle(total), identifier: "event.chat.uploadDone") {
                icon("checkmark", color: DIPTokens.Color.actionPrimary.swiftUIColor)
                Text(Self.finishedTitle(total)).font(DIPReferenceAssets.font("Inter-Medium", size: 14))
                    .foregroundStyle(DIPTokens.Color.textPrimary.swiftUIColor)
            }
        case .partial(let total, let sent, let failed):
            partial(total: total, sent: sent, failed: failed)
        case .newPhotos(let count):
            tappable(label: Self.newPhotosTitle(count), identifier: "event.chat.newPhotos") {
                icon("photo.on.rectangle.angled", color: DIPTokens.Color.actionPrimary.swiftUIColor)
                Text(Self.newPhotosTitle(count)).font(DIPReferenceAssets.font("Inter-Medium", size: 14))
                    .foregroundStyle(DIPTokens.Color.textPrimary.swiftUIColor)
            }
        }
    }

    // MARK: States

    private func uploading(total: Int, sent: Int, progress: Double) -> some View {
        HStack(spacing: 12) {
            thumbnailStack
            VStack(alignment: .leading, spacing: 6) {
                HStack(alignment: .firstTextBaseline) {
                    Text(Self.addingTitle(total)).font(DIPReferenceAssets.font("Inter-Medium", size: 14))
                        .foregroundStyle(DIPTokens.Color.textPrimary.swiftUIColor)
                    Spacer(minLength: 8)
                    Text(Self.progressSubtitle(sent: sent, total: total))
                        .font(DIPReferenceAssets.font("Inter-Regular", size: 12, relativeTo: .caption))
                        .foregroundStyle(.secondary).monospacedDigit()
                }
                .lineLimit(1)
                ProgressBar(value: progress, reduceMotion: reduceMotion)
            }
        }
        .padding(.horizontal, 12).padding(.vertical, 10)
        .frame(maxWidth: .infinity)
        .modifier(PillSurface())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel([Self.addingTitle(total), Self.progressSubtitle(sent: sent, total: total)].joined(separator: ", "))
        .accessibilityAddTraits(.updatesFrequently)
        .accessibilityIdentifier("event.chat.uploadProgress")
    }

    private func partial(total: Int, sent: Int, failed: Int) -> some View {
        let title = Self.partialTitle(sent: sent, total: total, failed: failed)
        let retryTitle = String(localized: "chat.photo.retry", defaultValue: "Try again", comment: "Retry a failed chat photo upload")
        return HStack(spacing: 10) {
            icon("exclamationmark", color: DIPTokens.Color.textError.swiftUIColor)
            Text(title).font(DIPReferenceAssets.font("Inter-Medium", size: 14))
                .foregroundStyle(DIPTokens.Color.textError.swiftUIColor)
                .lineLimit(2).fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 4)
            if let onRetry {
                Button(action: onRetry) {
                    Text(retryTitle).font(DIPReferenceAssets.font("Inter-Medium", size: 14))
                        .foregroundStyle(DIPTokens.Color.actionPrimary.swiftUIColor)
                        .padding(.horizontal, 12).frame(minHeight: 32)
                        .background(DIPTokens.Color.actionPrimary.swiftUIColor.opacity(0.12), in: Capsule())
                        .contentShape(Capsule())
                }
                .buttonStyle(DIPPressFeedbackStyle())
                .accessibilityIdentifier("event.chat.uploadRetry")
            }
        }
        .padding(.leading, 10).padding(.trailing, 8).padding(.vertical, 8)
        .frame(maxWidth: .infinity)
        .modifier(PillSurface())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(title)
        .accessibilityAction { onRetry?() }
        .accessibilityAction(named: Text(retryTitle)) { onRetry?() }
        .accessibilityIdentifier("event.chat.uploadFailed")
    }

    /// A compact, centered pill that opens the album when it can.
    @ViewBuilder private func tappable<Content: View>(label: String, identifier: String,
                                                      @ViewBuilder content: () -> Content) -> some View {
        let row = HStack(spacing: 8) {
            content()
            if onOpenAlbum != nil {
                Image(systemName: "chevron.right").font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(.secondary).accessibilityHidden(true)
            }
        }
        .padding(.leading, 8).padding(.trailing, 14).frame(minHeight: 40)
        .modifier(PillSurface())
        if let onOpenAlbum {
            Button(action: onOpenAlbum) { row }
                .buttonStyle(DIPPressFeedbackStyle(cornerRadius: CGFloat(DIPTokens.Radius.card)))
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(label)
                .accessibilityAddTraits(.isButton)
                .accessibilityHint(String(localized: "chat.newPhotos.hint", defaultValue: "Opens the album", comment: "VoiceOver hint of the new photos chip in the chat"))
                .accessibilityIdentifier(identifier)
        } else {
            row
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(label)
                .accessibilityIdentifier(identifier)
        }
    }

    // MARK: Pieces

    private func icon(_ symbol: String, color: Color) -> some View {
        Image(systemName: symbol).font(.system(size: 12, weight: .bold)).foregroundStyle(color)
            .frame(width: 26, height: 26).background(color.opacity(0.12), in: Circle())
            .accessibilityHidden(true)
    }

    /// Up to three overlapping rounded previews (a placeholder while none is prepared yet).
    private var thumbnailStack: some View {
        let shown = Array(thumbnails.suffix(3))
        return ZStack(alignment: .leading) {
            if shown.isEmpty {
                RoundedRectangle(cornerRadius: 8, style: .continuous)
                    .fill(DIPTokens.Color.surfaceMuted.swiftUIColor)
                    .frame(width: 36, height: 36)
                    .overlay {
                        Image(systemName: "photo").font(.system(size: 14, weight: .semibold))
                            .foregroundStyle(DIPTokens.Color.actionPrimary.swiftUIColor)
                    }
            } else {
                ForEach(Array(shown.enumerated()), id: \.offset) { index, bytes in
                    DIPMedia(.data(bytes)).scaledToFill()
                        .frame(width: 36, height: 36)
                        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous)
                            .strokeBorder(DIPTokens.Color.surfaceDefault.swiftUIColor, lineWidth: 2))
                        .offset(x: CGFloat(index) * 8)
                }
            }
        }
        .frame(width: 36 + CGFloat(max(0, shown.count - 1)) * 8, height: 36, alignment: .leading)
        .accessibilityHidden(true)
    }

    // MARK: Text

    static func addingTitle(_ total: Int) -> String {
        String(localized: "chat.upload.adding", defaultValue: "Adding \(total) photos", comment: "Activity chat upload status title while the member's photos upload; %lld = photos in this batch")
    }

    static func progressSubtitle(sent: Int, total: Int) -> String {
        String(localized: "chat.upload.progress", defaultValue: "\(sent) of \(total) sent", comment: "Activity chat upload status: photos sent so far; %1$lld = sent, %2$lld = photos in this batch")
    }

    static func finishedTitle(_ total: Int) -> String {
        String(localized: "chat.upload.done", defaultValue: "\(total) photos added to the album", comment: "Activity chat upload status after every photo of the batch was sent; %lld = photos sent")
    }

    static func partialTitle(sent: Int, total: Int, failed: Int) -> String {
        String(localized: "chat.upload.partial", defaultValue: "\(sent) of \(total) sent · \(failed) failed", comment: "Activity chat upload status when some photos failed; %1$lld = sent, %2$lld = photos in this batch, %3$lld = failed")
    }

    static func newPhotosTitle(_ count: Int) -> String {
        String(localized: "chat.newPhotos", defaultValue: "\(count) new photos", comment: "Chip in the activity chat that opens the album; %lld = number of photos added by others since the chat opened")
    }
}

/// White card surface with the hairline border and soft lift used for floating chat chrome.
private struct PillSurface: ViewModifier {
    func body(content: Content) -> some View {
        let shape = RoundedRectangle(cornerRadius: DIPTokens.Radius.card, style: .continuous)
        content
            .background(DIPTokens.Color.surfaceDefault.swiftUIColor, in: shape)
            .overlay(shape.strokeBorder(DIPTokens.Color.surfaceMuted.swiftUIColor, lineWidth: 1))
            .shadow(color: .black.opacity(0.08), radius: 12, y: 4)
    }
}

/// Thin rounded track with an action-colored fill that eases between values (a short linear step with Reduce Motion).
private struct ProgressBar: View {
    let value: Double
    let reduceMotion: Bool

    var body: some View {
        Capsule().fill(DIPTokens.Color.surfaceMuted.swiftUIColor)
            .frame(height: 4)
            .overlay(alignment: .leading) {
                GeometryReader { geometry in
                    Capsule().fill(DIPTokens.Color.actionPrimary.swiftUIColor)
                        .frame(width: max(4, geometry.size.width * min(1, max(0, value))))
                }
            }
            .clipShape(Capsule())
            .animation(reduceMotion ? DIPMotion.quick(reduceMotion: true) : .smooth(duration: 0.4), value: value)
            .accessibilityHidden(true)
    }
}

/// Debug captures only: `--chat-upload-fixture=progress` shows a three-photo run mid-upload and
/// `--chat-upload-fixture=done` its success state, without picking or uploading real photos. Always nil in Release.
enum ChatUploadFixture {
    case progress, done

    static let current: ChatUploadFixture? = switch MockLaunch.Flags.value(of: "--chat-upload-fixture=") {
    case "progress": .progress
    case "done": .done
    default: nil
    }

    var display: ChatPhotoStatus.Display {
        switch self {
        case .progress: ChatPhotoStatus.display(run: [.sent, .pending(0.6), .pending(0)], newPhotoCount: 0)
        case .done: .finished(total: 3)
        }
    }

    var thumbnails: [Data] {
        let bundle = Bundle.main.url(forResource: "DIPDesignSystem_DIPDesignSystem", withExtension: "bundle").flatMap(Bundle.init(url:))
        return ["album_Rectangle931", "album_Rectangle934", "album_Rectangle936"].compactMap {
            UIImage(named: $0, in: bundle, compatibleWith: nil)?.jpegData(compressionQuality: 0.7)
        }
    }
}
