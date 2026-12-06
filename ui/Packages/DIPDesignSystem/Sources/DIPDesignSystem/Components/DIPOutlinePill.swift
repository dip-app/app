#if canImport(SwiftUI)
    import SwiftUI

    /// Atom: the compact outlined pill for a value the member reads but cannot press (pill rule: outlined is
    /// informational, solid is pressable). A 2 pt `tint` capsule outline with the content in `tint`, at least 36 pt
    /// tall. Never wrap it in a Button.
    public struct DIPOutlinePill<Content: View>: View {
        /// Minimum height of the pill.
        nonisolated public static var minimumHeight: CGFloat { 36 }

        private let tint: Color
        private let content: Content

        public init(tint: Color = DIPTokens.Color.actionPrimary.swiftUIColor, @ViewBuilder content: () -> Content) {
            self.tint = tint
            self.content = content()
        }

        public var body: some View {
            HStack(spacing: 6) { content }
                .foregroundStyle(tint)
                .padding(.horizontal, 14).padding(.vertical, 6).frame(minHeight: Self.minimumHeight)
                .overlay(Capsule().strokeBorder(tint, lineWidth: 2))
        }
    }
#endif
