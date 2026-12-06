import Foundation

/// Pure geometry for the segmented toggle, unit tested without SwiftUI. Segments share the track
/// width equally; the thumb covers exactly one segment minus a uniform inset on every side.
public struct DIPSegmentedGeometry: Equatable, Sendable {
    public let trackWidth: Double
    public let trackHeight: Double
    public let segmentCount: Int
    public let inset: Double

    public init(trackWidth: Double, trackHeight: Double = 50, segmentCount: Int = 2, inset: Double = 5) {
        self.trackWidth = max(0, trackWidth)
        self.trackHeight = trackHeight
        self.segmentCount = max(1, segmentCount)
        self.inset = inset
    }

    public var segmentWidth: Double { trackWidth / Double(segmentCount) }
    public var thumbWidth: Double { max(0, segmentWidth - inset * 2) }
    public var thumbHeight: Double { max(0, trackHeight - inset * 2) }

    /// Left edge of the thumb when it sits on `index`.
    public func thumbX(for index: Int) -> Double {
        segmentWidth * Double(min(max(index, 0), segmentCount - 1)) + inset
    }

    /// Keeps a dragged thumb inside the track.
    public func clampedThumbX(_ x: Double) -> Double {
        min(max(x, thumbX(for: 0)), thumbX(for: segmentCount - 1))
    }

    /// Segment nearest to a thumb whose left edge is at `x` (where the thumb's centre lies).
    public func nearestIndex(thumbX x: Double) -> Int {
        guard segmentWidth > 0 else { return 0 }
        let centre = x + thumbWidth / 2
        return min(max(Int((centre / segmentWidth).rounded(.down)), 0), segmentCount - 1)
    }
}

#if canImport(SwiftUI)
    import SwiftUI
    #if canImport(UIKit)
        import UIKit
    #endif

    /// A two-or-more segment toggle (solid accent track, white thumb) with a white thumb that can be dragged: the thumb follows the finger
    /// anywhere on the track and, on release, springs to the nearest segment (DIPMotion.marker) and reports
    /// the choice. A tap on a segment still works. Each segment is a button with identifier
    /// `<identifierPrefix>.<segment id>` and the selected trait.
    public struct DIPSegmentedToggle<ID: Hashable & Sendable>: View {
        public struct Segment: Identifiable {
            public let id: ID
            public let title: String
            public let identifier: String
            public init(id: ID, title: String, identifier: String) {
                self.id = id; self.title = title; self.identifier = identifier
            }
        }

        private let segments: [Segment]
        private let selection: ID
        private let accent: Color
        private let inset: Double
        private let height: Double
        private let fontSize: CGFloat
        private let onSelect: (ID) -> Void
        @Environment(\.accessibilityReduceMotion) private var reduceMotion
        @State private var dragThumbX: Double?

        public init(
            segments: [Segment], selection: ID, accent: Color, height: Double = 50,
            inset: Double = 5, fontSize: CGFloat = 18, onSelect: @escaping (ID) -> Void
        ) {
            self.segments = segments
            self.selection = selection
            self.accent = accent
            self.inset = inset
            self.height = height
            self.fontSize = fontSize
            self.onSelect = onSelect
        }

        private var selectedIndex: Int { segments.firstIndex { $0.id == selection } ?? 0 }
        private var settle: Animation? { reduceMotion ? .linear(duration: DIPMotion.reducedMotionDuration) : DIPMotion.marker }

        public var body: some View {
            GeometryReader { proxy in
                let geometry = DIPSegmentedGeometry(
                    trackWidth: proxy.size.width, trackHeight: proxy.size.height, segmentCount: segments.count,
                    inset: inset)
                let thumbX = dragThumbX ?? geometry.thumbX(for: selectedIndex)
                let liveIndex = dragThumbX.map { geometry.nearestIndex(thumbX: $0) } ?? selectedIndex
                ZStack(alignment: .leading) {
                    track
                    Capsule().fill(.white)
                        .frame(width: geometry.thumbWidth, height: geometry.thumbHeight)
                        .offset(x: thumbX)
                        .accessibilityHidden(true)
                    HStack(spacing: 0) {
                        ForEach(Array(segments.enumerated()), id: \.element.id) { index, segment in
                            Button { choose(index) } label: {
                                Text(segment.title)
                                    .font(DIPReferenceAssets.font("Figtree-Regular", size: fontSize))
                                    .foregroundStyle(labelColor(selected: index == liveIndex))
                                    .lineLimit(1).minimumScaleFactor(0.8)
                                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                                    .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                            .accessibilityIdentifier(segment.identifier)
                            .accessibilityAddTraits(index == selectedIndex ? .isSelected : [])
                        }
                    }
                }
                .animation(dragThumbX == nil ? settle : nil, value: selectedIndex)
                .contentShape(Capsule())
                .modifier(DIPThumbDrag(
                    onChanged: { x in
                        dragThumbX = geometry.clampedThumbX(x - geometry.thumbWidth / 2)
                    },
                    onEnded: { x in
                        guard let x else { withAnimation(settle) { dragThumbX = nil }; return }
                        choose(geometry.nearestIndex(thumbX: geometry.clampedThumbX(x - geometry.thumbWidth / 2)))
                    }))
            }
            .frame(height: height)
            .accessibilityElement(children: .contain)
        }

        private var track: some View { Capsule().fill(accent) }

        private func labelColor(selected: Bool) -> Color { selected ? accent : .white }

        private func choose(_ index: Int) {
            let next = segments[min(max(index, 0), segments.count - 1)].id
            withAnimation(settle) { dragThumbX = nil }
            if next != selection {
                #if canImport(UIKit)
                    DIPHaptics.select()
                #endif
                onSelect(next)
            }
        }
    }

    /// Drags the thumb. On iOS 18 and later a SwiftUI `DragGesture` on scroll content keeps the scroll view from panning
    /// (Home's toggle sits in its vertical scroll view: a swipe that started on it neither scrolled nor let go), so
    /// there a UIKit pan that only begins for a mostly horizontal drag is used; vertical drags stay with the scroll view.
    /// `onChanged` gets the finger's x in the toggle; `onEnded` gets it on release, or nil when the drag was cancelled.
    private struct DIPThumbDrag: ViewModifier {
        let onChanged: (Double) -> Void
        let onEnded: (Double?) -> Void

        @ViewBuilder func body(content: Content) -> some View {
            #if canImport(UIKit)
                if #available(iOS 18.0, *) {
                    content.gesture(DIPHorizontalThumbPan(onChanged: onChanged, onEnded: onEnded))
                } else {
                    dragGesture(content)
                }
            #else
                dragGesture(content)
            #endif
        }

        private func dragGesture(_ content: Content) -> some View {
            content.simultaneousGesture(
                DragGesture(minimumDistance: 6)
                    .onChanged { onChanged(Double($0.location.x)) }
                    .onEnded { onEnded(Double($0.location.x)) })
        }
    }

    #if canImport(UIKit)
        @available(iOS 18.0, *)
        private struct DIPHorizontalThumbPan: UIGestureRecognizerRepresentable {
            let onChanged: (Double) -> Void
            let onEnded: (Double?) -> Void

            func makeCoordinator(converter: CoordinateSpaceConverter) -> Coordinator { Coordinator() }

            func makeUIGestureRecognizer(context: Context) -> UIPanGestureRecognizer {
                let pan = UIPanGestureRecognizer()
                pan.delegate = context.coordinator
                return pan
            }

            func handleUIGestureRecognizerAction(_ recognizer: UIPanGestureRecognizer, context: Context) {
                let x = Double(context.converter.localLocation.x)
                switch recognizer.state {
                case .began, .changed: onChanged(x)
                case .ended: onEnded(x)
                case .cancelled, .failed: onEnded(nil)
                default: break
                }
            }

            final class Coordinator: NSObject, UIGestureRecognizerDelegate {
                /// Only a mostly horizontal drag moves the thumb; anything else fails at once and scrolls.
                func gestureRecognizerShouldBegin(_ recognizer: UIGestureRecognizer) -> Bool {
                    guard let pan = recognizer as? UIPanGestureRecognizer else { return false }
                    // Judge by the distance moved so far (a slow drag has almost no velocity); fall back to velocity for a flick.
                    let moved = pan.translation(in: pan.view)
                    let direction = hypot(moved.x, moved.y) >= 4 ? moved : pan.velocity(in: pan.view)
                    return abs(direction.x) > abs(direction.y)
                }
            }
        }
    #endif
#endif
