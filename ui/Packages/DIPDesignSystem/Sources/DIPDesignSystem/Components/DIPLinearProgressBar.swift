#if canImport(SwiftUI)
    import SwiftUI

    /// Atom: a thin rounded track with an `actionPrimary` fill that eases between values (a short linear step with
    /// Reduce Motion). Decorative: the host describes the progress in words (for example "2 of 3 sent").
    public struct DIPLinearProgressBar: View {
        /// Track height of the standard bar.
        public static let height: CGFloat = 4

        private let value: Double
        @Environment(\.accessibilityReduceMotion) private var reduceMotion

        /// `value` in 0...1; values outside are clamped.
        public init(value: Double) { self.value = value }

        /// The filled share of the track for `value`, clamped to 0...1.
        nonisolated public static func fraction(_ value: Double) -> Double { min(1, max(0, value)) }

        public var body: some View {
            Capsule().fill(DIPTokens.Color.surfaceMuted.swiftUIColor)
                .frame(height: Self.height)
                .overlay(alignment: .leading) {
                    GeometryReader { geometry in
                        Capsule().fill(DIPTokens.Color.actionPrimary.swiftUIColor)
                            .frame(width: max(Self.height, geometry.size.width * Self.fraction(value)))
                    }
                }
                .clipShape(Capsule())
                .animation(reduceMotion ? DIPMotion.quick(reduceMotion: true) : .smooth(duration: 0.4), value: value)
                .accessibilityHidden(true)
        }
    }
#endif
