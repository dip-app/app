#if canImport(SwiftUI)
    import SwiftUI
    #if canImport(UIKit)
        import UIKit
    #endif

    /// Molecule: the app's one toast (snackbar). A capsule at least 48 pt tall with an optional leading slot (faces
    /// via `DIPToastFaces`, or a `DIPToastIcon`), up to three lines of text and an optional text action such as Undo.
    /// `ink` (default) sits on the white app; `light` is for dark backgrounds such as the photo viewer. Informational:
    /// the toast itself is never a button, and `dipToast` announces it to VoiceOver when it appears.
    public struct DIPToast<Leading: View>: View {
        public enum Tone: Sendable { case ink, light }

        /// A short text action at the trailing edge (Undo). Its whole 44 pt box is the hit area.
        public struct Action {
            let title: String
            let identifier: String
            let handler: () -> Void
            public init(_ title: String, identifier: String, handler: @escaping () -> Void) {
                self.title = title
                self.identifier = identifier
                self.handler = handler
            }
        }

        private let message: String
        private let identifier: String
        private let tone: Tone
        private let action: Action?
        private let leading: Leading

        public init(
            _ message: String, identifier: String, tone: Tone = .ink, action: Action? = nil,
            @ViewBuilder leading: () -> Leading
        ) {
            self.message = message
            self.identifier = identifier
            self.tone = tone
            self.action = action
            self.leading = leading()
        }

        private var foreground: Color { tone == .ink ? .white : DIPTokens.Color.textPrimary.swiftUIColor }
        private var background: Color {
            tone == .ink ? DIPTokens.Color.navigationBackground.swiftUIColor : DIPTokens.Color.surfaceDefault.swiftUIColor
        }
        private var hasLeading: Bool { Leading.self != EmptyView.self }

        public var body: some View {
            HStack(spacing: 10) {
                leading
                Text(message)
                    .font(DIPReferenceAssets.font("Inter-Medium", size: 14, relativeTo: .subheadline))
                    .foregroundStyle(foreground)
                    .multilineTextAlignment(hasLeading ? .leading : .center)
                    .lineLimit(3)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityIdentifier(identifier)
                                    if let action {
                    Button(action: action.handler) {
                        Text(action.title)
                            .font(DIPReferenceAssets.font("Inter-Medium", size: 14, relativeTo: .subheadline).weight(.bold))
                            .foregroundStyle(DIPTokens.Color.actionPrimary.swiftUIColor)
                            .frame(minWidth: 44, minHeight: 44)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(DIPPressFeedbackStyle())
                    .accessibilityIdentifier(action.identifier)
                }
            }
            .padding(.leading, hasLeading ? 8 : 20)
            .padding(.trailing, action == nil ? 20 : 10)
            .padding(.vertical, 6)
            .frame(minHeight: 48)
            .background(background, in: Capsule())
            .shadow(color: .black.opacity(tone == .ink ? 0.18 : 0.12), radius: 12, y: 4)
            .accessibilityElement(children: .contain)
        }
    }

    extension DIPToast where Leading == EmptyView {
        public init(_ message: String, identifier: String, tone: Tone = .ink, action: Action? = nil) {
            self.init(message, identifier: identifier, tone: tone, action: action) { EmptyView() }
        }
    }

    /// Atom: the toast's leading status glyph in a 32 pt circle (a check for done, an exclamation mark for a failure).
    public struct DIPToastIcon: View {
        public enum Kind: Sendable { case success, failure, info }
        private let kind: Kind

        public init(_ kind: Kind) { self.kind = kind }

        private var symbol: String {
            switch kind {
            case .success: "checkmark"
            case .failure: "exclamationmark"
            case .info: "info"
            }
        }

        public var body: some View {
            Image(systemName: symbol).font(.system(size: 14, weight: .bold))
                .foregroundStyle(.white)
                .frame(width: 32, height: 32)
                .background(kind == .failure ? DIPTokens.Color.textError.swiftUIColor : DIPTokens.Color.actionPrimary.swiftUIColor, in: Circle())
                .accessibilityHidden(true)
        }
    }

    /// Atom: up to three overlapping 32 pt faces that lead a toast about people ("Invites sent to Alex and Jordan"),
    /// each ringed in the toast colour so the overlap reads. Decorative: the text names the people.
    public struct DIPToastFaces<Face: View>: View {
        private let count: Int
        private let face: (Int) -> Face

        public static var maximumVisible: Int { 3 }

        public init(count: Int, @ViewBuilder face: @escaping (Int) -> Face) {
            self.count = Self.visibleCount(count)
            self.face = face
        }

        static func visibleCount(_ count: Int) -> Int { max(0, min(count, maximumVisible)) }

        public var body: some View {
            HStack(spacing: -10) {
                ForEach(0..<count, id: \.self) { index in
                    face(index)
                        .frame(width: 32, height: 32).clipShape(Circle())
                        .overlay(Circle().strokeBorder(DIPTokens.Color.navigationBackground.swiftUIColor, lineWidth: 2))
                        .zIndex(Double(count - index))
                }
            }
            .accessibilityHidden(true)
        }
    }

    /// Presents one toast at a time from `item`: it drops in at `edge`, is announced to VoiceOver, and clears itself
    /// after `seconds` (at least 10 s while VoiceOver or Switch Control runs). An item with a new `id` replaces the
    /// current toast; a changed item with the same `id` updates it in place (no re-entry) and restarts the timer. Hosts keep only the optional item; timing, motion and announcements live here.
    public struct DIPToastPresenter<Item: Identifiable & Equatable, Toast: View>: ViewModifier {
        @Binding var item: Item?
        let edge: VerticalEdge
        let inset: CGFloat
        let seconds: Double
        let announcement: (Item) -> String?
        let toast: (Item) -> Toast
        @Environment(\.accessibilityReduceMotion) private var reduceMotion

        public func body(content: Content) -> some View {
            content
                .overlay(alignment: edge == .top ? .top : .bottom) {
                    if let item {
                        toast(item)
                            .padding(.horizontal, 20)
                            .padding(edge == .top ? .top : .bottom, inset)
                            .transition(reduceMotion ? .opacity : .opacity.combined(with: .move(edge: edge == .top ? .top : .bottom)))
                            .id(item.id)
                    }
                }
                .animation(item == nil ? DIPMotion.toastOut(reduceMotion: reduceMotion) : DIPMotion.toastIn(reduceMotion: reduceMotion), value: item?.id)
                .onChange(of: item) { _, _ in
                    if let item, let text = announcement(item) { AccessibilityNotification.Announcement(text).post() }
                }
                .task(id: item) {
                    guard item != nil else { return }
                    #if canImport(UIKit)
                        let assistive = UIAccessibility.isVoiceOverRunning || UIAccessibility.isSwitchControlRunning
                    #else
                        let assistive = false
                    #endif
                    try? await Task.sleep(for: .seconds(assistive ? max(seconds, 10) : seconds))
                    guard !Task.isCancelled else { return }
                    item = nil
                }
        }
    }

    /// A plain one-line toast item for hosts that only show text ("Saved to Photos"). Each new message gets a new id.
    public struct DIPToastMessage: Identifiable, Equatable, Sendable {
        public let id = UUID()
        public let text: String
        public init(_ text: String) { self.text = text }
    }

    extension View {
        /// Shows `toast(item)` while `item` is set, the app's one way to present a `DIPToast`. See `DIPToastPresenter`.
        public func dipToast<Item: Identifiable & Equatable, Toast: View>(
            _ item: Binding<Item?>, edge: VerticalEdge = .top, inset: CGFloat = 12, seconds: Double = 3,
            announcement: @escaping (Item) -> String? = { _ in nil },
            @ViewBuilder toast: @escaping (Item) -> Toast
        ) -> some View {
            modifier(DIPToastPresenter(item: item, edge: edge, inset: inset, seconds: seconds, announcement: announcement, toast: toast))
        }
    }
#endif
