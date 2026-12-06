#if canImport(SwiftUI)
    import SwiftUI

    /// Component: a few overlapping rounded photo previews, each offset to the right of the previous one with a white
    /// keyline, the most recent on top (the photo counterpart of `DIPAvatarGroup`'s overlapping faces). With no
    /// previews it shows one muted tile with a photo symbol. The host supplies each preview view (already loaded; no
    /// fetching here) and decides which ones to show. Decorative.
    public struct DIPThumbnailStack<Thumbnail: View>: View {
        /// How many previews a stack normally shows.
        nonisolated public static var maximumVisible: Int { 3 }

        private let count: Int
        private let size: CGFloat
        private let step: CGFloat
        private let cornerRadius: CGFloat
        private let thumbnail: (Int) -> Thumbnail

        /// `count` previews; `thumbnail(index)` draws preview `index` (0 is the back one). Each is framed to `size`
        /// and clipped; scale the content to fill.
        public init(
            count: Int, size: CGFloat = 36, step: CGFloat = 8, cornerRadius: CGFloat = 8,
            @ViewBuilder thumbnail: @escaping (Int) -> Thumbnail
        ) {
            self.count = max(0, count)
            self.size = size
            self.step = step
            self.cornerRadius = cornerRadius
            self.thumbnail = thumbnail
        }

        /// Width of a stack of `count` previews (one tile's width when empty).
        nonisolated public static func width(count: Int, size: CGFloat, step: CGFloat) -> CGFloat {
            size + CGFloat(max(0, count - 1)) * step
        }

        public var body: some View {
            let shape = RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
            ZStack(alignment: .leading) {
                if count == 0 {
                    shape.fill(DIPTokens.Color.surfaceMuted.swiftUIColor)
                        .frame(width: size, height: size)
                        .overlay {
                            Image(systemName: "photo").font(.system(size: 14, weight: .semibold))
                                .foregroundStyle(DIPTokens.Color.actionPrimary.swiftUIColor)
                        }
                } else {
                    ForEach(0..<count, id: \.self) { index in
                        thumbnail(index)
                            .frame(width: size, height: size)
                            .clipShape(shape)
                            .overlay(shape.strokeBorder(DIPTokens.Color.surfaceDefault.swiftUIColor, lineWidth: 2))
                            .offset(x: CGFloat(index) * step)
                    }
                }
            }
            .frame(width: Self.width(count: count, size: size, step: step), height: size, alignment: .leading)
            .accessibilityHidden(true)
        }
    }
#endif
