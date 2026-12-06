#if canImport(SwiftUI)
    import SwiftUI

    /// White card surface for floating status chrome (for example the chat's photo status above the composer): card
    /// radius, hairline `surfaceMuted` border and a soft lift. The light counterpart of the dark ink toasts.
    public struct DIPFloatingCardSurface: ViewModifier {
        public init() {}
        public func body(content: Content) -> some View {
            let shape = RoundedRectangle(cornerRadius: DIPTokens.Radius.card, style: .continuous)
            content
                .background(DIPTokens.Color.surfaceDefault.swiftUIColor, in: shape)
                .overlay(shape.strokeBorder(DIPTokens.Color.surfaceMuted.swiftUIColor, lineWidth: 1))
                .shadow(color: .black.opacity(0.08), radius: 12, y: 4)
        }
    }

    extension View {
        /// Draws the view on the floating white card surface (`DIPFloatingCardSurface`).
        public func dipFloatingCardSurface() -> some View { modifier(DIPFloatingCardSurface()) }
    }

    /// Atom: a small SF Symbol on a lightly tinted circle that leads a status line (a check for done, an exclamation
    /// mark for a failure). Decorative: the status text carries the meaning.
    public struct DIPStatusIconBadge: View {
        public static let size: CGFloat = 26

        private let systemName: String
        private let tint: Color

        public init(systemName: String, tint: Color = DIPTokens.Color.actionPrimary.swiftUIColor) {
            self.systemName = systemName
            self.tint = tint
        }

        public var body: some View {
            Image(systemName: systemName).font(.system(size: 12, weight: .bold)).foregroundStyle(tint)
                .frame(width: Self.size, height: Self.size)
                .background(tint.opacity(0.12), in: Circle())
                .accessibilityHidden(true)
        }
    }
#endif
