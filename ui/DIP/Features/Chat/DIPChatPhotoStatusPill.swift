import DIPDesignSystem
import SwiftUI

/// Floating status above the activity chat composer. A composition of design-system pieces: the floating card
/// surface, `DIPThumbnailStack`, `DIPLinearProgressBar` and `DIPStatusIconBadge`. What it shows comes from the pure
/// `ChatPhotoStatus` mapping (ChatPhotoStatus.swift).
struct DIPChatPhotoStatusPill: View {
    let display: ChatPhotoStatus.Display
    /// Local previews of the run's photos, most recent last; up to three are stacked.
    var thumbnails: [Data] = []
    /// Opens the album (success and new photos); nil makes those states plain status.
    var onOpenAlbum: (() -> Void)?
    var onRetry: (() -> Void)?

    var body: some View {
        switch display {
        case .hidden:
            EmptyView()
        case .uploading(let total, let sent, let progress):
            uploading(total: total, sent: sent, progress: progress)
        case .finished(let total):
            tappable(label: Self.finishedTitle(total), identifier: "event.chat.uploadDone") {
                DIPStatusIconBadge(systemName: "checkmark")
                Text(Self.finishedTitle(total)).font(DIPReferenceAssets.font("Inter-Medium", size: 14))
                    .foregroundStyle(DIPTokens.Color.textPrimary.swiftUIColor)
            }
        case .partial(let total, let sent, let failed):
            partial(total: total, sent: sent, failed: failed)
        case .newPhotos(let count):
            tappable(label: Self.newPhotosTitle(count), identifier: "event.chat.newPhotos") {
                DIPStatusIconBadge(systemName: "photo.on.rectangle.angled")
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
                DIPLinearProgressBar(value: progress)
            }
        }
        .padding(.horizontal, 12).padding(.vertical, DIPTokens.Spacing.related)
        .frame(maxWidth: .infinity)
        .dipFloatingCardSurface()
        .accessibilityElement(children: .ignore)
        .accessibilityLabel([Self.addingTitle(total), Self.progressSubtitle(sent: sent, total: total)].joined(separator: ", "))
        .accessibilityAddTraits(.updatesFrequently)
        .accessibilityIdentifier("event.chat.uploadProgress")
    }

    private func partial(total: Int, sent: Int, failed: Int) -> some View {
        let title = Self.partialTitle(sent: sent, total: total, failed: failed)
        let retryTitle = String(localized: "chat.photo.retry", defaultValue: "Try again", comment: "Retry a failed chat photo upload")
        return HStack(spacing: DIPTokens.Spacing.related) {
            DIPStatusIconBadge(systemName: "exclamationmark", tint: DIPTokens.Color.textError.swiftUIColor)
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
        .padding(.leading, DIPTokens.Spacing.related).padding(.trailing, 8).padding(.vertical, 8)
        .frame(maxWidth: .infinity)
        .dipFloatingCardSurface()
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
        .dipFloatingCardSurface()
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

    /// The run's newest previews (up to three), stacked; a placeholder tile while none is prepared yet.
    private var thumbnailStack: some View {
        let shown = Array(thumbnails.suffix(DIPThumbnailStack<EmptyView>.maximumVisible))
        return DIPThumbnailStack(count: shown.count) { index in
            DIPMedia(.data(shown[index])).scaledToFill()
        }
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
        let names = MockLaunch.Flags.contains("--ad2-climbing")
            ? ["CragPhoto1", "CragPhoto2", "CragPhoto3"] : ["album_Rectangle931", "album_Rectangle934", "album_Rectangle936"]
        return names.compactMap {
            UIImage(named: $0, in: bundle, compatibleWith: nil)?.jpegData(compressionQuality: 0.7)
        }
    }
}
