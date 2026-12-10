#if canImport(SwiftUI)
    import SwiftUI

    /// Shared prototype timing. Interactive Figma transitions use 0.3s EASE_OUT.
    /// The Active/Memories SLOW preset exports its 0.625061s duration but no spring coefficients.
    public enum DIPMotion {
        public static let navigationDuration = 0.3
        public static let sectionDuration = 0.6250614523887634
        public static let reducedMotionDuration = 0.12

        public static func navigation(reduceMotion: Bool = false) -> Animation {
            reduceMotion
                ? .linear(duration: reducedMotionDuration)
                : .easeOut(duration: navigationDuration)
        }

        /// Attendee faces pop in one after another (spring 0.42/0.62, 0.07 s apart, at most seven steps).
        public static let facePop: Animation = .spring(response: 0.42, dampingFraction: 0.62)
        public static func facePopDelay(index: Int) -> Double { 0.08 + Double(min(max(index, 0), 6)) * 0.07 }
        /// When the label beside a face stack ("16 going") pops in: once the last face has mostly landed.
        public static func afterFacesDelay(count: Int) -> Double {
            count > 0 ? facePopDelay(index: count - 1) + 0.24 : facePopDelay(index: 0)
        }

        /// The navigation marker settles like a physical selector rather than easing linearly.
        public static let marker: Animation = .spring(response: 0.38, dampingFraction: 0.82)

        /// The icon circle on an action state pops in with a little overshoot (opacity only with Reduce Motion).
        public static func affordance(reduceMotion: Bool = false) -> Animation {
            reduceMotion
                ? .linear(duration: reducedMotionDuration)
                : .spring(response: 0.45, dampingFraction: 0.68)
        }

        /// A content swap driven by a filter toggle: short ease, plain cross-fade (no slide) with Reduce Motion.
        public static let filterDuration = 0.25
        public static func filter(reduceMotion: Bool = false) -> Animation {
            reduceMotion
                ? .linear(duration: reducedMotionDuration)
                : .easeInOut(duration: filterDuration)
        }

        public static func section(reduceMotion: Bool = false) -> Animation {
            reduceMotion
                ? .linear(duration: reducedMotionDuration)
                : .smooth(duration: sectionDuration, extraBounce: 0)
        }

        /// A small in-place change: a banner dismissed, a tab of a sheet switched, a row inserted (0.2 s ease).
        public static let quickDuration = 0.2
        public static func quick(reduceMotion: Bool = false) -> Animation {
            reduceMotion
                ? .linear(duration: reducedMotionDuration)
                : .easeInOut(duration: quickDuration)
        }

        /// Loaded content replacing its skeleton (or an empty or failure state): a short cross-fade instead of a hard
        /// cut, so the page settles rather than flashes. Opacity only, so it reads the same under Reduce Motion.
        public static let revealDuration = 0.25
        public static func reveal(reduceMotion: Bool = false) -> Animation {
            reduceMotion
                ? .linear(duration: reducedMotionDuration)
                : .easeOut(duration: revealDuration)
        }
        public static var revealTransition: AnyTransition { .opacity }
        /// A page skeleton waits this long before fading in, so a load that finishes sooner shows no skeleton at all.
        public static let skeletonGrace = 0.15

        /// A transient toast arriving: settles from above without a visible bounce. Leaving: `toastOut`.
        public static func toastIn(reduceMotion: Bool = false) -> Animation {
            reduceMotion
                ? .linear(duration: reducedMotionDuration)
                : .spring(response: 0.35, dampingFraction: 0.85)
        }

        public static func toastOut(reduceMotion: Bool = false) -> Animation {
            reduceMotion
                ? .linear(duration: reducedMotionDuration)
                : .easeOut(duration: quickDuration)
        }

        /// Toasts drop in from the top edge with a fade; Reduce Motion fades only.
        public static func toastTransition(reduceMotion: Bool = false) -> AnyTransition {
            reduceMotion ? .opacity : .opacity.combined(with: .move(edge: .top))
        }

        /// A state change of the main action (Join becoming the chat entry): a lively spring; none with Reduce Motion
        /// (the colour and label still change, instantly).
        public static func stateChange(reduceMotion: Bool = false) -> Animation? {
            reduceMotion ? nil : .spring(response: 0.5, dampingFraction: 0.72)
        }
    }

    /// An overlay state of the persistent navigation component, not a second navigation bar.
    public struct DIPBottomBarAction: Equatable {
        public enum Style: Equatable {
            case standard, accent, complete
        }

        public let title: String
        public let style: Style
        public let identifier: String
        public let value: String?
        /// Optional design-system image shown in a white circle at the trailing edge of the action.
        public let icon: String?
        /// Work in flight: `DIPProgressIndicator` (a wheel of member faces by default) turns in the trailing white
        /// icon circle; under Reduce Motion one still face, no loop. Presentation only; activation is the host's call.
        public let showsProgress: Bool
        /// Whether pressing the action changes something (`commit`: Join, Save, Send; felt as a slight haptic)
        /// or only moves somewhere (`navigate`: open chat, view album; silent). See `DIPHaptics`.
        public let kind: Kind

        public enum Kind: Equatable, Sendable { case navigate, commit }

        public init(
            title: String, style: Style = .standard, identifier: String, value: String? = nil,
            icon: String? = nil, showsProgress: Bool = false, kind: Kind = .navigate
        ) {
            self.kind = kind
            self.title = title
            self.style = style
            self.identifier = identifier
            self.value = value
            self.icon = icon
            self.showsProgress = showsProgress
        }
    }
#endif
