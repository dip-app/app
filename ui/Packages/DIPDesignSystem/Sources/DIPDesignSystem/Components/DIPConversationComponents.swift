#if canImport(SwiftUI)
import SwiftUI

/// Shared press feedback darkens an opaque surface instead of fading it through underlying content.
public struct DIPPressFeedbackStyle: ButtonStyle {
    /// Corner radius of the darkening overlay for rectangular surfaces such as a tappable row; nil keeps the capsule.
    private let cornerRadius: CGFloat?
    public init(cornerRadius: CGFloat? = nil) { self.cornerRadius = cornerRadius }
    public func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .overlay {
                Group {
                    if let cornerRadius { RoundedRectangle(cornerRadius: cornerRadius).fill(.black.opacity(configuration.isPressed ? 0.08 : 0)) }
                    else { Capsule().fill(.black.opacity(configuration.isPressed ? 0.08 : 0)) }
                }
                .allowsHitTesting(false)
            }
            .animation(.easeOut(duration: 0.1), value: configuration.isPressed)
    }
}

/// Native, multiline composer shared by chat and photo discussions. The host owns focus/drafts/commands.
public struct DIPMessageComposer: View {
    public enum Style { case standard, photoOverlay }
    @Binding private var text: String
    @FocusState private var isFocused: Bool
    private let placeholder: String
    private let isSending: Bool
    private let errorMessage: String?
    private let identifierPrefix: String
    private let style: Style
    private let avatar: AnyView?
    private let sendIcon: AnyView
    private let onSend: () -> Void
    private let onFocusChange: (Bool) -> Void
    /// Default limit (photo comments). Chat passes its own, smaller one.
    public static let maximumLength = 2_000
    private let limit: Int

    public init(
        text: Binding<String>, placeholder: String, isSending: Bool = false,
        errorMessage: String? = nil, identifierPrefix: String, maximumLength: Int = DIPMessageComposer.maximumLength,
        onSend: @escaping () -> Void, onFocusChange: @escaping (Bool) -> Void = { _ in }
    ) {
        limit = maximumLength
        _text = text; self.placeholder = placeholder; self.isSending = isSending
        self.errorMessage = errorMessage; self.identifierPrefix = identifierPrefix
        self.style = .standard; self.avatar = nil
        self.sendIcon = AnyView(Image(systemName: "arrow.up").font(.system(size: 20, weight: .semibold)))
        self.onSend = onSend; self.onFocusChange = onFocusChange
    }

    public init<Avatar: View, SendIcon: View>(
        text: Binding<String>, placeholder: String, isSending: Bool = false,
        errorMessage: String? = nil, identifierPrefix: String, style: Style = .photoOverlay,
        maximumLength: Int = DIPMessageComposer.maximumLength, avatar: () -> Avatar, sendIcon: () -> SendIcon, onSend: @escaping () -> Void,
        onFocusChange: @escaping (Bool) -> Void = { _ in }
    ) {
        limit = maximumLength
        _text = text; self.placeholder = placeholder; self.isSending = isSending
        self.errorMessage = errorMessage; self.identifierPrefix = identifierPrefix; self.style = style
        self.avatar = AnyView(avatar()); self.sendIcon = AnyView(sendIcon()); self.onSend = onSend; self.onFocusChange = onFocusChange
    }

    /// The send control's three states: nothing (or too much) to send, ready, or a send in flight.
    public enum SendState: Equatable, Sendable { case disabled, ready, sending }

    public static func sendState(text: String, isSending: Bool, maximumLength: Int = DIPMessageComposer.maximumLength) -> SendState {
        if isSending { return .sending }
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        return !trimmed.isEmpty && text.count <= maximumLength ? .ready : .disabled
    }

    private var sendState: SendState { Self.sendState(text: text, isSending: isSending, maximumLength: limit) }
    private var canSend: Bool { sendState == .ready }

    /// Placeholder ink: the text colour at 70% (about 5.9:1 on white; the earlier light grey failed 4.5:1).
    private var placeholderColor: Color { DIPTokens.Color.textPrimary.swiftUIColor.opacity(0.7) }

    private var standardRow: some View {
            HStack(alignment: .bottom, spacing: 10) {
                HStack(spacing: avatar == nil ? 0 : 17) {
                    if let avatar { avatar.frame(width: 40, height: 40).clipShape(Circle()).accessibilityHidden(true) }
                    TextField(placeholder, text: $text, axis: .vertical)
                        .font(DIPReferenceAssets.font("Inter-Regular", size: 14))
                        .foregroundStyle(DIPTokens.Color.textPrimary.swiftUIColor)
                        .lineLimit(1...4)
                        .focused($isFocused)
                        .onChange(of: isFocused) { _, focused in onFocusChange(focused) }
                        .submitLabel(.send)
                        .onSubmit { if canSend { onSend() } }
                        .accessibilityLabel(placeholder)
                        .accessibilityIdentifier(identifierPrefix + ".message")
                        .padding(.trailing, style == .photoOverlay ? 14 : 0)
                }
                .padding(.leading, avatar == nil ? 16 : 5)
                .padding(.trailing, style == .photoOverlay ? 0 : 16)
                .padding(.vertical, avatar == nil ? 14 : 5)
                .frame(minHeight: 50)
                .background(style == .photoOverlay ? Color.white : DIPTokens.Color.surfaceMuted.swiftUIColor,
                            in: RoundedRectangle(cornerRadius: 25))
                Button(action: onSend) {
                    Group {
                        if isSending {
                            ProgressView().tint(style == .photoOverlay ? DIPTokens.Color.actionPrimary.swiftUIColor : .white)
                        }
                        else { sendIcon.frame(width: 20, height: 20) }
                    }
                    .foregroundStyle(style == .photoOverlay
                        ? DIPTokens.Color.actionPrimary.swiftUIColor.opacity(canSend || isSending ? 1 : 0.45)
                        : Color.white)
                    .frame(width: 50, height: 50)
                    .background(style == .photoOverlay ? Color.white
                        : DIPTokens.Color.actionPrimary.swiftUIColor.opacity(canSend || isSending ? 1 : 0.4),
                                in: Circle())
                    .contentShape(Circle())
                }
                .buttonStyle(DIPPressFeedbackStyle())
                .disabled(!canSend)
                .accessibilityLabel(Text("Send", bundle: .module))
                .accessibilityValue(
                    isSending
                        ? String(
                            localized: "ds.composer.sending", defaultValue: "Sending", bundle: .module,
                            comment: "Accessibility value of the send button while a message is being sent")
                        : (canSend
                            ? ""
                            : String(
                                localized: "ds.composer.messageHint", defaultValue: "Enter a message within the character limit",
                                bundle: .module,
                                comment: "Accessibility value of the disabled send button in the chat composer")))
                .accessibilityIdentifier(identifierPrefix + ".send")
            }
    }

    /// Photo viewer composer: a 48 pt white pill (32 pt avatar, readable placeholder) and a solid purple 48 pt send
    /// circle with a white icon; the disabled state is a flat grey circle so it reads as inactive on the dark scrim.
    private var photoRow: some View {
        HStack(alignment: .center, spacing: 8) {
            HStack(spacing: 10) {
                if let avatar { avatar.frame(width: 32, height: 32).clipShape(Circle()).accessibilityHidden(true) }
                TextField("", text: $text, prompt: Text(placeholder).foregroundStyle(placeholderColor), axis: .vertical)
                    .font(DIPReferenceAssets.font("Inter-Regular", size: 15, relativeTo: .body))
                    .foregroundStyle(DIPTokens.Color.textPrimary.swiftUIColor)
                    .lineLimit(1...4)
                    .focused($isFocused)
                    .onChange(of: isFocused) { _, focused in onFocusChange(focused) }
                    .submitLabel(.send)
                    .onSubmit { if canSend { onSend() } }
                    .accessibilityLabel(placeholder)
                    .accessibilityIdentifier(identifierPrefix + ".message")
            }
            .padding(.leading, 8).padding(.trailing, 16).padding(.vertical, 8)
            .frame(minHeight: 48)
            .background(.white, in: RoundedRectangle(cornerRadius: 24))
            Button(action: onSend) {
                Group {
                    if sendState == .sending { ProgressView().tint(.white) }
                    else { sendIcon.frame(width: 20, height: 20) }
                }
                .foregroundStyle(.white)
                .frame(width: 48, height: 48)
                .background(sendState == .disabled ? DIPTokens.Color.actionComplete.swiftUIColor : DIPTokens.Color.actionPrimary.swiftUIColor, in: Circle())
                .contentShape(Circle())
            }
            .buttonStyle(DIPPressFeedbackStyle())
            .disabled(!canSend)
            .accessibilityLabel(Text("Send", bundle: .module))
            .accessibilityValue(
                isSending
                    ? String(
                        localized: "ds.composer.sending", defaultValue: "Sending", bundle: .module,
                        comment: "Accessibility value of the send button while a message is being sent")
                    : (canSend
                        ? ""
                        : String(
                            localized: "ds.composer.commentHint", defaultValue: "Type a comment to send", bundle: .module,
                            comment: "Accessibility value of the disabled send button in the photo comment composer")))
            .accessibilityIdentifier(identifierPrefix + ".send")
        }
    }

    public var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let errorMessage {
                VStack(alignment: .leading, spacing: 6) {
                    Label(errorMessage, systemImage: "exclamationmark.circle")
                        .font(.footnote).foregroundStyle(DIPTokens.Color.textError.swiftUIColor)
                        .accessibilityIdentifier(identifierPrefix + ".error")
                    Button(action: onSend) {
                        Text("Try Again", bundle: .module).dipHitSlop(horizontal: 12, vertical: 14)
                    }
                        .font(.footnote.weight(.semibold))
                        .disabled(!canSend)
                        .accessibilityIdentifier(identifierPrefix + ".retry")
                }
                .padding(style == .photoOverlay ? 12 : 0)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(style == .photoOverlay ? Color.white : .clear,
                            in: RoundedRectangle(cornerRadius: 16))
            }
            if style == .photoOverlay { photoRow } else { standardRow }
            if text.count > limit - 200 {
                Text("\(text.count)/\(limit)")
                    .font(.caption).foregroundStyle(text.count > limit ? DIPTokens.Color.textError.swiftUIColor : .secondary)
                    .frame(maxWidth: .infinity, alignment: .trailing)
                    .accessibilityIdentifier(identifierPrefix + ".length")
            }
        }
    }
}

/// Value-only message presentation; repository identities and SDK types remain outside the library.
/// The body is text (default) or any content such as a photo; `reactions` is drawn straddling the bubble's bottom corner
/// (left on the member's own messages, right on everyone else's), as in the promo.
public struct DIPConversationBubble: View {
    private let showsAuthor: Bool
    private let showsTimestamp: Bool
    private let showsAvatar: Bool
    private let authorName: String
    private let timestamp: Date
    private let isOwn: Bool
    private let avatar: AnyView
    private let content: AnyView
    private let reactions: AnyView?
    private let actions: AnyView?
    private let identifier: String?
    private let accessibilityContent: String

    public init<Avatar: View>(
        authorName: String, text: String, timestamp: Date, isOwn: Bool, showsAuthor: Bool = true, showsTimestamp: Bool = true, showsAvatar: Bool = true,
        selectableText: Bool = true, avatar: () -> Avatar
    ) {
        self.init(authorName: authorName, timestamp: timestamp, isOwn: isOwn, showsAuthor: showsAuthor, showsTimestamp: showsTimestamp,
                  showsAvatar: showsAvatar, accessibilityContent: text, avatar: avatar,
                  content: { DIPConversationText(text: text, isOwn: isOwn, selectable: selectableText) },
                  reactions: { EmptyView() }, actions: { EmptyView() })
    }

    /// `identifier` and `actions` belong to the message element itself; the reaction chips stay separate elements
    /// (each its own button) beside it.
    public init<Avatar: View, Content: View, Reactions: View, Actions: View>(
        authorName: String, timestamp: Date, isOwn: Bool, showsAuthor: Bool = true, showsTimestamp: Bool = true, showsAvatar: Bool = true,
        accessibilityContent: String, identifier: String? = nil, avatar: () -> Avatar, @ViewBuilder content: () -> Content,
        @ViewBuilder reactions: () -> Reactions, @ViewBuilder actions: () -> Actions
    ) {
        self.showsAuthor = showsAuthor; self.showsTimestamp = showsTimestamp; self.showsAvatar = showsAvatar
        self.authorName = authorName; self.timestamp = timestamp
        self.isOwn = isOwn; self.avatar = AnyView(avatar()); self.content = AnyView(content())
        self.reactions = Reactions.self == EmptyView.self ? nil : AnyView(reactions())
        self.actions = Actions.self == EmptyView.self ? nil : AnyView(actions())
        self.identifier = identifier
        self.accessibilityContent = accessibilityContent
    }

    private var ownAuthorLabel: String {
        String(
            localized: "ds.conversation.you", defaultValue: "You", bundle: .module,
            comment: "Author label on the member's own chat messages")
    }

    private var core: some View {
        HStack(alignment: .bottom, spacing: 8) {
            if isOwn { Spacer(minLength: 36) }
            else {
                Group {
                    if showsAvatar { avatar.clipShape(Circle()) }
                    else { Color.clear }
                }
                .frame(width: 32, height: 32).accessibilityHidden(true)
            }
            VStack(alignment: isOwn ? .trailing : .leading, spacing: 5) {
                if showsAuthor {
                    Text(isOwn ? ownAuthorLabel : authorName)
                        .font(DIPReferenceAssets.font("Figtree-Bold", size: 13))
                        .accessibilityHidden(true)
                }
                content
                    .anchorPreference(key: BubbleBounds.self, value: .bounds) { $0 }
                    // Room under the bubble for chips that hang half below its edge.
                    .padding(.bottom, reactions == nil ? 0 : 18)
                if showsTimestamp {
                    Text(timestamp, style: .time).font(.caption2).foregroundStyle(.secondary)
                        .accessibilityHidden(true)
                }
            }
            if !isOwn { Spacer(minLength: 36) }
        }
        .foregroundStyle(DIPTokens.Color.textPrimary.swiftUIColor)
    }

    public var body: some View {
        core
            .accessibilityElement(children: .combine)
            .accessibilityLabel(accessibilityContent)
            .accessibilityValue(
                String(
                    localized: "ds.conversation.bubble.value",
                    defaultValue: "\(isOwn ? ownAuthorLabel : authorName), \(timestamp.formatted(date: .abbreviated, time: .shortened))",
                    bundle: .module,
                    comment: "Accessibility value of a chat message; %1$@ = author name or You, %2$@ = date and time sent")
            )
            .accessibilityActions { if let actions { actions } }
            .modifier(OptionalIdentifier(identifier: identifier))
            .overlayPreferenceValue(BubbleBounds.self) { anchor in
                if let reactions, let anchor {
                    GeometryReader { geometry in
                        let rect = geometry[anchor]
                        // Straddles the bubble's bottom corner: left on own messages, right on others' (promo). Only
                        // 10 pt overlaps the bubble, inside its 12 pt text padding, so no text is covered.
                        reactions
                            .fixedSize()
                            .alignmentGuide(.leading) { isOwn ? -(rect.minX - 10) : -(rect.maxX - $0.width + 10) }
                            .alignmentGuide(.top) { _ in -(rect.maxY - 10) }
                            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                    }
                }
            }
    }
}

private struct BubbleBounds: PreferenceKey {
    static let defaultValue: Anchor<CGRect>? = nil
    static func reduce(value: inout Anchor<CGRect>?, nextValue: () -> Anchor<CGRect>?) { value = value ?? nextValue() }
}

private struct OptionalIdentifier: ViewModifier {
    let identifier: String?
    func body(content: Content) -> some View {
        if let identifier { content.accessibilityIdentifier(identifier) } else { content }
    }
}

/// The text body of a chat bubble: purple tint for the member's own messages, grey for everyone else's.
public struct DIPConversationText: View {
    private let text: String
    private let isOwn: Bool
    private let selectable: Bool
    public init(text: String, isOwn: Bool, selectable: Bool = true) { self.text = text; self.isOwn = isOwn; self.selectable = selectable }
    public var body: some View {
        let label = Text(text)
            .font(DIPReferenceAssets.font("Inter-Regular", size: 14))
            .foregroundStyle(DIPTokens.Color.textPrimary.swiftUIColor)
            .padding(.horizontal, 15).padding(.vertical, 12)
            .background(isOwn ? DIPTokens.Color.actionPrimary.swiftUIColor.opacity(0.16)
                              : DIPTokens.Color.surfaceMuted.swiftUIColor,
                        in: RoundedRectangle(cornerRadius: 20))
        if selectable { label.textSelection(.enabled) } else { label }
    }
}

/// One reaction count on a chat item: a white pill with a soft shadow (promo), tinted when it is the member's own.
/// Pressable (solid): tapping it gives or takes back that reaction.
public struct DIPReactionChip: View {
    public enum Kind: Sendable { case heart, thumbsUp }
    private let kind: Kind
    private let count: Int
    private let isMine: Bool
    private let action: () -> Void
    public init(kind: Kind, count: Int, isMine: Bool, action: @escaping () -> Void) {
        self.kind = kind; self.count = count; self.isMine = isMine; self.action = action
    }

    /// Heart pink and thumbs-up purple, as in the promo.
    public static func color(_ kind: Kind) -> Color {
        switch kind {
        case .heart: Color(red: 0.91, green: 0.27, blue: 0.545)
        case .thumbsUp: DIPTokens.Color.actionPrimary.swiftUIColor
        }
    }
    public static func symbol(_ kind: Kind) -> String { kind == .heart ? "heart.fill" : "hand.thumbsup.fill" }

    private var tint: Color { Self.color(kind) }

    private var label: some View {
        HStack(spacing: 4) {
            Image(systemName: Self.symbol(kind)).font(.system(size: 13, weight: .semibold)).foregroundStyle(tint)
            // A lone reaction shows just the symbol (promo); counts appear from two.
            if count > 1 {
                Text(count.formatted()).font(DIPReferenceAssets.font("Inter-Medium", size: 12))
                    .foregroundStyle(DIPTokens.Color.textPrimary.swiftUIColor).monospacedDigit()
            }
        }
        .padding(.horizontal, 10).frame(minWidth: 39, minHeight: 27)
    }

    private var pill: some View {
        let fill: Color = isMine ? tint.opacity(0.14) : .clear
        let stroke: Color = isMine ? tint.opacity(0.5) : .clear
        return label
            .background(Capsule().fill(fill))
            .background(Capsule().fill(Color.white))
            .overlay(Capsule().strokeBorder(stroke, lineWidth: 1))
            .shadow(color: .black.opacity(0.12), radius: 4, y: 1)
            .contentShape(Capsule())
    }

    private var hint: String {
        isMine ? String(localized: "ds.reaction.hint.remove", defaultValue: "Removes your reaction", bundle: .module, comment: "VoiceOver hint of the member's own reaction chip")
               : String(localized: "ds.reaction.hint.add", defaultValue: "Adds your reaction", bundle: .module, comment: "VoiceOver hint of a reaction chip the member has not given")
    }

    private var value: String {
        isMine ? String(localized: "ds.reaction.mine", defaultValue: "Includes yours", bundle: .module, comment: "VoiceOver value of a chat reaction chip that includes the member's own reaction") : ""
    }

    public var body: some View {
        Button(action: action) { pill.dipHitSlop(vertical: 8) }
            .buttonStyle(DIPPressFeedbackStyle())
            .accessibilityLabel(Self.accessibilityLabel(kind: kind, count: count))
            .accessibilityValue(value)
            .accessibilityHint(hint)
    }

    public static func accessibilityLabel(kind: Kind, count: Int) -> String {
        switch kind {
        case .heart: String(localized: "ds.reaction.hearts", defaultValue: "\(count) hearts", bundle: .module, comment: "VoiceOver label of a heart reaction chip; %lld = number of hearts")
        case .thumbsUp: String(localized: "ds.reaction.thumbsUp", defaultValue: "\(count) thumbs up", bundle: .module, comment: "VoiceOver label of a thumbs-up reaction chip; %lld = number of thumbs up")
        }
    }
}

/// "Someone is typing": a grey bubble with three pulsing dots (still dots with Reduce Motion), and a caption.
public struct DIPTypingBubble: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    private let caption: String
    public init(caption: String) { self.caption = caption }
    public var body: some View {
        HStack(spacing: 8) {
            // Paused (static dots) with Reduce Motion, so nothing redraws on a timer.
            TimelineView(.animation(minimumInterval: 0.2, paused: reduceMotion)) { context in
                let phase = Int(context.date.timeIntervalSinceReferenceDate / 0.2) % 6
                HStack(spacing: 4) {
                    ForEach(0..<3, id: \.self) { index in
                        Circle().fill(DIPTokens.Color.textPrimary.swiftUIColor.opacity(reduceMotion || phase % 3 != index ? 0.35 : 0.8))
                            .frame(width: 7, height: 7)
                            .offset(y: reduceMotion || phase % 3 != index ? 0 : -2)
                    }
                }
                .animation(.easeInOut(duration: 0.2), value: phase)
            }
            .padding(.horizontal, 14).padding(.vertical, 12)
            .background(DIPTokens.Color.surfaceMuted.swiftUIColor, in: RoundedRectangle(cornerRadius: 20))
            Text(caption).font(.caption).foregroundStyle(.secondary).lineLimit(1)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(caption)
    }
}

public struct DIPPhotoAttributionTag: View {
    private let name: String
    private let avatar: AnyView
    public init<Avatar: View>(name: String, avatar: () -> Avatar) {
        self.name = name; self.avatar = AnyView(avatar())
    }
    public var body: some View {
        HStack(spacing: 13.4) {
            avatar.frame(width: 36.667, height: 36.667).clipShape(Circle()).accessibilityHidden(true)
            Text(name).font(DIPReferenceAssets.font("Figtree-Regular", size: 18)).lineLimit(1)
        }
        .foregroundStyle(.black)
        .padding(.leading, 8.333).padding(.trailing, 16.667)
        .frame(minHeight: 50).background(.white, in: Capsule())
        .accessibilityElement(children: .combine)
    }
}
#endif

extension View {
    /// Grows the tap target by the given slop on each side without changing layout: the padding and shape are applied
    /// inside a `Button` label and the layout padding is taken back out. Use to reach the 44 pt minimum on small text.
    public func dipHitSlop(horizontal: CGFloat = 0, vertical: CGFloat = 0) -> some View {
        padding(.horizontal, horizontal).padding(.vertical, vertical)
            .contentShape(Rectangle())
            .padding(.horizontal, -horizontal).padding(.vertical, -vertical)
    }
}

/// The layout decision behind `dipFixedFrame`: fixed sizes hold at every size except accessibility Dynamic Type,
/// where they become minimums so text can grow and wrap instead of clipping.
public enum DIPAdaptiveSizing {
    public static func isRelaxed(_ size: DynamicTypeSize) -> Bool { size.isAccessibilitySize }
    /// The line limit to apply: `limit` normally, unlimited at accessibility sizes.
    public static func lineLimit(_ limit: Int?, size: DynamicTypeSize) -> Int? { isRelaxed(size) ? nil : limit }
}

private struct DIPFixedFrame: ViewModifier {
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    let width: CGFloat?
    let height: CGFloat?
    let alignment: Alignment
    func body(content: Content) -> some View {
        let relaxed = DIPAdaptiveSizing.isRelaxed(dynamicTypeSize)
        content.frame(
            minWidth: width, maxWidth: relaxed ? nil : width,
            minHeight: height, maxHeight: relaxed ? nil : height, alignment: alignment)
    }
}

private struct DIPAdaptiveLineLimit: ViewModifier {
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    let limit: Int?
    func body(content: Content) -> some View {
        content.lineLimit(DIPAdaptiveSizing.lineLimit(limit, size: dynamicTypeSize))
    }
}

extension View {
    /// A fixed width and/or height at normal sizes (identical to `.frame(width:height:)`), a minimum at
    /// accessibility Dynamic Type sizes so content can grow.
    public func dipFixedFrame(width: CGFloat? = nil, height: CGFloat? = nil, alignment: Alignment = .center) -> some View {
        modifier(DIPFixedFrame(width: width, height: height, alignment: alignment))
    }
    /// `lineLimit(limit)` at normal sizes, unlimited at accessibility Dynamic Type sizes.
    public func dipLineLimit(_ limit: Int?) -> some View { modifier(DIPAdaptiveLineLimit(limit: limit)) }
}
