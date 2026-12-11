import Foundation

/// The bell's badge text: the number up to nine, then "9+". Accessibility labels keep the true count.
public enum DIPBadgeCount {
    public static func text(_ count: Int) -> String { count > 9 ? "9+" : "\(max(0, count))" }
}

#if canImport(SwiftUI)
    import SwiftUI
    import CoreText
    #if canImport(UIKit)
        import UIKit
    #endif

    /// Original Home reference resources. No network or Firebase dependency.
    public enum DIPReferenceAssets {
        public static func image(_ name: String) -> Image { Image(name, bundle: .module) }
        private static let registration: Void = {
            for file in [
                "Figtree[wght].ttf", "FjallaOne-Regular.ttf", "Inter-Regular.otf", "Inter-Medium.otf",
                "Inter-LightItalic.otf", "Inter-Light.otf", "Inter-Italic.otf",
            ] {
                let name = (file as NSString).deletingPathExtension
                let ext = (file as NSString).pathExtension
                if let url = Bundle.module.url(forResource: name, withExtension: ext) {
                    CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
                }
            }
        }()
        public static func font(_ name: String, size: CGFloat, relativeTo style: Font.TextStyle = .body) -> Font {
            _ = registration
            return .custom(boldTextEnabled ? boldVariant(of: name) : name, size: size, relativeTo: style)
        }
        /// The next heavier bundled face for Bold Text users (iOS Settings > Display > Bold Text). Faces without a
        /// heavier sibling (Fjalla One, Figtree Bold) are returned unchanged. Default users never reach this.
        public static func boldVariant(of name: String) -> String {
            switch name {
            case "Figtree-Regular": return "Figtree-Bold"
            case "Inter-Light": return "Inter-Regular"
            case "Inter-LightItalic": return "Inter-Italic"
            case "Inter-Regular": return "Inter-Medium"
            default: return name
            }
        }
        private static var boldTextEnabled: Bool {
            #if canImport(UIKit)
                // Newer SDKs isolate this property to the main actor; read it there from any caller.
                if Thread.isMainThread { return MainActor.assumeIsolated { UIAccessibility.isBoldTextEnabled } }
                return DispatchQueue.main.sync { UIAccessibility.isBoldTextEnabled }
            #else
                return false
            #endif
        }
    }

    private struct DIPHeaderHostedKey: EnvironmentKey { static let defaultValue = false }

    extension EnvironmentValues {
        /// True when the shell draws the shared tab header itself (fixed while pages slide). A page's own
        /// `DIPHomeHeader` then only reserves its space, so page layout does not change.
        public var dipHeaderHosted: Bool {
            get { self[DIPHeaderHostedKey.self] }
            set { self[DIPHeaderHostedKey.self] = newValue }
        }
    }

    /// Shared visual elements use the measured Figma geometry; product data remains an input.
    public struct DIPHomeHeader: View {
        @Environment(\.dipHeaderHosted) private var hosted
        @Environment(\.accessibilityReduceMotion) private var reduceMotion
        let title: String
        let unreadCount: Int
        private let profileAvatar: AnyView
        let onNotifications: () -> Void
        let onProfile: () -> Void
        public init(
            title: String, unreadCount: Int, onNotifications: @escaping () -> Void, onProfile: @escaping () -> Void
        ) {
            self.title = title
            self.unreadCount = unreadCount
            self.profileAvatar = AnyView(DIPReferenceAssets.image("Image").resizable())
            self.onNotifications = onNotifications
            self.onProfile = onProfile
        }
        public init<Avatar: View>(
            title: String, unreadCount: Int, profileAvatar: () -> Avatar,
            onNotifications: @escaping () -> Void, onProfile: @escaping () -> Void
        ) {
            self.title = title
            self.unreadCount = unreadCount
            self.profileAvatar = AnyView(profileAvatar())
            self.onNotifications = onNotifications
            self.onProfile = onProfile
        }
        public var body: some View {
            if hosted {
                // The shell draws the header; keep the same height so the page does not shift.
                Color.clear.frame(height: 50).accessibilityHidden(true)
            } else {
                content
            }
        }

        private var content: some View {
            HStack {
                // A changed title blur-replaces in place while the outlined pill animates to the new width.
                ZStack {
                    if reduceMotion {
                        Text(title).id(title).transition(.opacity)
                    } else {
                        Text(title).id(title).transition(.blurReplace)
                    }
                }
                .font(DIPReferenceAssets.font("Figtree-Regular", size: 20))
                .foregroundStyle(DIPTokens.Color.actionPrimary.swiftUIColor)
                .frame(height: 22).accessibilityAddTraits(.isHeader)
                .padding(.horizontal, 20).padding(.vertical, 14)
                // Informational label, so outlined (pill rule: solid = pressable, outline = informational).
                .overlay(Capsule().strokeBorder(DIPTokens.Color.actionPrimary.swiftUIColor, lineWidth: 2))
                .animation(reduceMotion ? .linear(duration: DIPMotion.reducedMotionDuration) : DIPMotion.marker, value: title)
                Spacer(minLength: 10)
                HStack(spacing: 10) {
                    Button(action: onNotifications) {
                        HStack(spacing: 6) {
                            DIPReferenceAssets.image("HeroiconsOutlineBellAlert").resizable().frame(
                                width: 25, height: 24)
                            Text(DIPBadgeCount.text(unreadCount))
                                .font(DIPReferenceAssets.font("Figtree-Regular", size: 19.636))
                                .foregroundStyle(DIPTokens.Color.notificationAccent.swiftUIColor)
                        }
                        .padding(.leading, 10).padding(.trailing, 12)
                        .frame(height: 40).background(.white, in: Capsule())
                        // Hit area grows to the 44 pt minimum; layout is unchanged.
                        .dipHitSlop(vertical: 2)
                    }
                    .accessibilityLabel(
                        String(
                            localized: "ds.home.notifications.label", defaultValue: "Notifications, \(unreadCount) unread",
                            bundle: .module,
                            comment: "Accessibility label of the Home bell; %lld = unread notification count")
                    ).accessibilityIdentifier(
                        "home.notifications")
                    Rectangle().fill(Color.black.opacity(0.2)).frame(width: 1, height: 14).frame(width: 0)
                    Button(action: onProfile) {
                        profileAvatar.frame(width: 40, height: 40)
                            .dipHitSlop(horizontal: 2, vertical: 2)
                    }
                    .accessibilityLabel(Text("Open profile", bundle: .module)).accessibilityIdentifier("home.profile")
                }
                .padding(5).frame(height: 50)
                .background(DIPTokens.Color.surfaceMuted.swiftUIColor, in: Capsule())
            }
            .buttonStyle(DIPIconPressStyle())
            // Fixed shell chrome (the page reserves 50 pt for it): its text stops growing past xxxLarge so the
            // pinned bar never covers the page. Normal sizes are untouched.
            .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
        }
    }

    /// Home "This Week's Challenge" card (Figma 46:1017). Theme artwork and accent are inputs
    /// (resolved from the weekly-theme catalog by the app); the geometry is the original mascot crop.
    public struct DIPChallengeCard: View {
        let category: String
        let participationText: String
        let accessibilityText: String
        let accent: Color
        let titleColor: Color
        private let avatarStack: AnyView?
        private let artwork: AnyView?
        let onSelect: () -> Void
        @Environment(\.dynamicTypeSize) private var dynamicTypeSize
        @Environment(\.accessibilityReduceMotion) private var reduceMotion

        public init(category: String, participantCount: Int, avatars: [String], onSelect: @escaping () -> Void) {
            self.init(category: category, participationText: Self.participationText(participantCount),
                      accessibilityLabel: Self.accessibilityText(category: category, participantCount: participantCount),
                      accent: DIPTokens.Color.challengeAccent.swiftUIColor, titleColor: .white,
                      artwork: DIPReferenceAssets.image("Mascot").resizable(),
                      avatarStack: avatars.isEmpty ? nil : AnyView(DIPReferenceAvatarStack(names: avatars)), onSelect: onSelect)
        }
        public init<Artwork: View, Avatars: View>(
            category: String, participantCount: Int, artwork: () -> Artwork, avatarStack: () -> Avatars,
            onSelect: @escaping () -> Void
        ) {
            self.init(category: category, participationText: Self.participationText(participantCount),
                      accessibilityLabel: Self.accessibilityText(category: category, participantCount: participantCount),
                      accent: DIPTokens.Color.challengeAccent.swiftUIColor, titleColor: .white,
                      artwork: artwork(), avatarStack: AnyView(avatarStack()), onSelect: onSelect)
        }
        /// Theme-driven card. Pass nil `artwork` for a title-only (unknown theme) card and nil
        /// `avatarStack` when no participant faces exist: the pill then shows text only.
        public init<Artwork: View>(
            category: String, participationText: String, accessibilityLabel: String, accent: Color, titleColor: Color,
            artwork: Artwork?, avatarStack: AnyView?, onSelect: @escaping () -> Void
        ) {
            self.category = category
            self.participationText = participationText
            self.accessibilityText = accessibilityLabel
            self.accent = accent
            self.titleColor = titleColor
            self.artwork = artwork.map { AnyView($0) }
            self.avatarStack = avatarStack
            self.onSelect = onSelect
        }
        private static func participationText(_ count: Int) -> String {
            String(
                localized: "ds.challenge.participation", defaultValue: "+ \(count) others participating", bundle: .module,
                comment: "Home challenge card pill; %lld = number of other members participating")
        }
        private static func accessibilityText(category: String, participantCount: Int) -> String {
            String(
                localized: "ds.challenge.accessibility",
                defaultValue: "This week’s challenge: \(category), \(participantCount) others participating",
                bundle: .module,
                comment: "Accessibility label of the Home challenge card; %1$@ = challenge category, %2$lld = number of other members participating")
        }
        public var body: some View {
            let large = dynamicTypeSize.isAccessibilitySize
            Button(action: onSelect) {
                ZStack(alignment: .topLeading) {
                    RoundedRectangle(cornerRadius: 20).fill(accent)
                    if let artwork {
                        // Export is the original image fill; replicate its Figma crop within the mascot node.
                        // The crop was drawn for a 362 pt card (402 pt screen); it scales with the card width
                        // (0.8x to 1.1x) and is masked to the card's sides and bottom so narrow screens never spill.
                        GeometryReader { proxy in
                            artwork
                                .frame(width: 314.16, height: 231.968)
                                .offset(x: 28.315, y: -17.427)
                                .frame(width: 350, height: 222, alignment: .topLeading).clipped()
                                .offset(y: -19)
                                .scaleEffect(min(max(proxy.size.width / 362, 0.8), 1.1), anchor: .topLeading)
                        }
                        // Sides and bottom follow the card's rounded shape; the top stays open because the artwork
                        // deliberately rises above the card edge (Figma).
                        .mask(UnevenRoundedRectangle(bottomLeadingRadius: 20, bottomTrailingRadius: 20).padding(.top, -80))
                        .accessibilityHidden(true)
                    }
                    VStack(alignment: .leading, spacing: 0) {
                        Spacer(minLength: 0)
                        Text(category.uppercased())
                            .font(DIPReferenceAssets.font("FjallaOne-Regular", size: 40, relativeTo: .largeTitle))
                            .foregroundStyle(titleColor).lineLimit(large ? 2 : 1).minimumScaleFactor(0.5)
                            .frame(minHeight: 50).frame(height: large ? nil : 50).padding(.leading, 10)
                        HStack(alignment: large ? .bottom : .top) {
                            HStack(spacing: 10) {
                                if let avatarStack { avatarStack }
                                // "+N others" ticks to the new number when someone joins (numeric roll; plain swap under Reduce Motion).
                                Text(participationText)
                                    .font(DIPReferenceAssets.font("Inter-Regular", size: 14))
                                    .foregroundStyle(.black).frame(minHeight: 22)
                                    .fixedSize(horizontal: false, vertical: true)
                                    .contentTransition(reduceMotion ? .identity : .numericText())
                                    .animation(reduceMotion ? nil : .spring(response: 0.45, dampingFraction: 0.8), value: participationText)
                            }
                            .padding(.leading, avatarStack == nil ? 12 : 4).padding(.trailing, 12).padding(.vertical, 4)
                            .background(.white, in: Capsule())
                            Spacer(minLength: 0)
                            Text("→").font(DIPReferenceAssets.font("Inter-Medium", size: 20))
                                .rotationEffect(.degrees(-45))
                                .foregroundStyle(.black).frame(width: 30, height: 30)
                                .background(.white, in: Circle())
                                .accessibilityHidden(true)
                        }
                    }
                    .padding(5)
                }
                .frame(minHeight: 225)
                .frame(height: large ? nil : 225)
                .contentShape(RoundedRectangle(cornerRadius: 20))
            }
            .buttonStyle(DIPCardPressStyle())
            .accessibilityLabel(accessibilityText)
            .accessibilityHint(Text("Opens the challenge details", bundle: .module))
            .accessibilityIdentifier("home.challenge")
        }
    }

    private struct DIPReferenceAvatarStack: View {
        let names: [String]
        var body: some View {
            HStack(spacing: -4) {
                ForEach(Array(names.enumerated()), id: \.offset) { _, name in
                    DIPReferenceAssets.image(name).resizable().frame(width: 22, height: 22)
                }
            }.accessibilityHidden(true)
        }
    }

    public struct DIPPhotoEventCard: View {
        let title: String
        let locality: String
        private let identifier: String
        private let artwork: AnyView
        private let avatarStack: AnyView
        let attendeeCount: Int
        /// Text of the reward pill ("+50 pts"); nil hides it.
        let rewardText: String?
        /// Spoken form of the reward ("Worth 25 points"); supplied by the caller from DIPPointsFormat.
        let rewardAccessibility: String?
        let width: CGFloat
        let shade: Double
        let onSelect: () -> Void
        /// Faces in the avatar stack, so the "going" count pops in after the last one lands.
        let avatarCount: Int
        @Environment(\.dynamicTypeSize) private var dynamicTypeSize
        /// Informational: the event overlaps the member's calendar. Never hides or disables the card.
        private var calendarBadge: CalendarBadge = .none
        /// Which calendar-overlap badge the card shows.
        public enum CalendarBadge: Equatable, Sendable {
            case none
            /// Overlaps another DIP event the member joined: amber warning.
            case conflict
            /// Overlaps only the member's own calendar: neutral gray calendar badge.
            case busy
        }
        /// Marks the card with the calendar-overlap badge (trailing, below the going chip).
        public func calendarBadge(_ badge: CalendarBadge) -> Self {
            var copy = self
            copy.calendarBadge = badge
            return copy
        }
        /// The member has joined this event: a blurred, purple-washed photo and a "Joined" chip, so joined events
        /// stand apart from the ones still open to join at a glance. Informational, the card still opens the event.
        private var isJoined = false
        public func joined(_ joined: Bool) -> Self {
            var copy = self
            copy.isJoined = joined
            return copy
        }
        /// Only members of the event's team can see it: a mint "Team" chip takes the "going" count's place (the faces
        /// stay, and the count is still spoken). Informational, the card still opens the event.
        private var isTeamOnly = false
        public func teamOnly(_ isTeam: Bool) -> Self {
            var copy = self
            copy.isTeamOnly = isTeam
            return copy
        }
        private var joinedText: String {
            String(
                localized: "ds.eventCard.joined", defaultValue: "Joined", bundle: .module,
                comment: "Event card status: the member has joined this event")
        }
        public init(
            title: String, locality: String, imageName: String, avatars: [String],
            attendeeCount: Int, width: CGFloat = 163, shade: Double = 0.1, onSelect: @escaping () -> Void
        ) {
            self.rewardText = nil
            self.rewardAccessibility = nil
            self.title = title
            self.locality = locality
            self.identifier = imageName
            self.artwork = AnyView(DIPReferenceAssets.image(imageName).resizable().scaledToFill())
            self.avatarStack = AnyView(DIPReferenceAvatarStack(names: avatars))
            self.avatarCount = avatars.count
            self.attendeeCount = attendeeCount
            self.width = width
            self.shade = shade
            self.onSelect = onSelect
        }
        public init<Artwork: View, Avatars: View>(
            title: String, locality: String, identifier: String, attendeeCount: Int, avatarCount: Int = 0,
            rewardText: String? = nil, rewardAccessibility: String? = nil,
            width: CGFloat = 163, shade: Double = 0.1,
            artwork: () -> Artwork, avatarStack: () -> Avatars, onSelect: @escaping () -> Void
        ) {
            self.rewardText = rewardText
            self.rewardAccessibility = rewardAccessibility
            self.avatarCount = avatarCount
            self.title = title
            self.locality = locality
            self.identifier = identifier
            self.attendeeCount = attendeeCount
            self.width = width
            self.shade = shade
            self.artwork = AnyView(artwork())
            self.avatarStack = AnyView(avatarStack())
            self.onSelect = onSelect
        }
        /// Title, date and place (the card shows them on two lines; spoken with a comma), team, attendance and reward.
        private var spokenLabel: String {
            var parts = [title, locality.replacingOccurrences(of: "\n", with: ", ")]
            if isTeamOnly { parts.append(DIPTeamText.teamEvent) }
            if attendeeCount > 0 {
                parts.append(
                    String(
                        localized: "ds.eventCard.attending", defaultValue: "\(attendeeCount) attending", bundle: .module,
                        comment: "Event card attendance line; %lld = number of people attending"))
            }
            if isJoined { parts.append(joinedText) }
            else if let reward = rewardAccessibility ?? rewardText { parts.append(reward) }
            return parts.joined(separator: ", ")
        }
        private var calendarValue: String {
            switch calendarBadge {
            case .conflict:
                return String(
                    localized: "ds.eventCard.calendarConflict", defaultValue: "Overlaps another activity you joined",
                    bundle: .module, comment: "Accessibility value on an event card that overlaps another joined event")
            case .busy:
                return String(
                    localized: "ds.eventCard.calendarBusy", defaultValue: "Busy at this time", bundle: .module,
                    comment: "Accessibility value on an event card that overlaps the member's own calendar")
            case .none: return ""
            }
        }
        public var body: some View {
            Button(action: onSelect) {
                VStack(alignment: .leading, spacing: 0) {
                    // Nobody has joined yet: no "0 Attending" tag (and no empty avatar stack). A team event keeps its
                    // "Team" chip in that spot.
                    if attendeeCount > 0 || isTeamOnly {
                        HStack(spacing: -4) {
                            // At accessibility sizes the faces give way so the count keeps one line (it wrapped
                            // per syllable, "16 / goi / ng", inside the narrow card).
                            if attendeeCount > 0, !dynamicTypeSize.isAccessibilitySize { avatarStack }
                            Group {
                                if isTeamOnly {
                                    // Same size and place as the "going" count it replaces.
                                    DIPTeamChip(DIPTeamText.team)
                                        .accessibilityIdentifier("home.event.team")
                                } else {
                                    Text("\(attendeeCount) going", bundle: .module)
                                        .font(DIPReferenceAssets.font("Inter-Regular", size: 14))
                                        .foregroundStyle(.black)
                                        .lineLimit(1).minimumScaleFactor(0.6)
                                        .dipFixedFrame(height: 22).padding(.horizontal, 7)
                                        .background(.white, in: Capsule())
                                }
                            }
                            // Follows the faces: pops in once the last one has landed, not with the first.
                            .modifier(GoingCountPopIn(delay: DIPMotion.afterFacesDelay(
                                count: dynamicTypeSize.isAccessibilitySize || attendeeCount == 0 ? 0 : avatarCount)))
                        }
                        .fixedSize(horizontal: !dynamicTypeSize.isAccessibilitySize, vertical: true)
                    }
                    if isJoined || rewardText != nil {
                        // Joined events show the "Joined" chip in place of the points: the member already committed, so the
                        // reward no longer sells it.
                        HStack(spacing: 6) {
                            if isJoined { joinedChip }
                            if let rewardText, !isJoined {
                                // Informational (not tappable): the same white chip as "going", with a filled star.
                                HStack(spacing: 4) {
                                    Image(systemName: "star.fill").font(.system(size: 12))
                                        .foregroundStyle(DIPTokens.Color.notificationAccent.swiftUIColor)
                                    Text(rewardText).font(DIPReferenceAssets.font("Inter-Regular", size: 14)).foregroundStyle(.black)
                                        .lineLimit(1).minimumScaleFactor(0.6)
                                }
                                .dipFixedFrame(height: 22).padding(.horizontal, 8)
                                .background(.white, in: Capsule())
                                .accessibilityElement(children: .ignore)
                                .accessibilityLabel(Text(rewardAccessibility ?? rewardText))
                                .accessibilityIdentifier("home.event.points")
                            }
                        }
                        .padding(.top, 6)
                    }
                    Spacer(minLength: 0)
                    VStack(alignment: .leading, spacing: 1) {
                        // Up to three lines inside the card padding; shrinks only as a last resort.
                        Text(title.uppercased())
                            .font(DIPReferenceAssets.font("FjallaOne-Regular", size: 20, relativeTo: .title3))
                            .lineLimit(3).minimumScaleFactor(0.75).multilineTextAlignment(.leading)
                            .fixedSize(horizontal: false, vertical: true)
                            .frame(maxWidth: .infinity, alignment: .leading)
                        Text(locality)
                            .font(DIPReferenceAssets.font("Inter-LightItalic", size: 11))
                            .lineLimit(2).multilineTextAlignment(.leading)
                            .fixedSize(horizontal: false, vertical: true)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    .foregroundStyle(.white).padding(10)
                }
                .padding(5)
                .frame(width: width, alignment: .leading)
                .dipFixedFrame(height: 205, alignment: .leading)
                .background {
                    cardArtwork
                        .overlay(.black.opacity(shade))
                        // Keeps the white title/locality readable on light category photos (V1-10).
                        .overlay { DIPPhotoScrim() }
                }
                .overlay(alignment: .topTrailing) {
                    if calendarBadge != .none {
                        let isConflict = calendarBadge == .conflict
                        Image(systemName: isConflict ? "exclamationmark.triangle.fill" : "calendar.badge.clock")
                            .font(.system(size: 13, weight: .bold))
                            .foregroundStyle((isConflict ? DIPTokens.Color.textOnCalendarConflict : DIPTokens.Color.textOnCalendarBusy).swiftUIColor)
                            .frame(width: 28, height: 28)
                            .background((isConflict ? DIPTokens.Color.calendarConflict : DIPTokens.Color.calendarBusy).swiftUIColor, in: Circle())
                            // The light gray needs a ring to stay visible on pale photos (design audit).
                            .overlay { if !isConflict { Circle().strokeBorder(.white, lineWidth: 1.5) } }
                            // Below the going (or Team) chip, which can span the card's full width.
                            .padding(.top, isJoined ? 64 : 46).padding(.trailing, 10)
                            .accessibilityHidden(true)
                            .accessibilityIdentifier(isConflict ? "home.event.calendarConflict" : "home.event.calendarBusy")
                    }
                }
                .clipShape(RoundedRectangle(cornerRadius: 20))
                .contentShape(RoundedRectangle(cornerRadius: 20))
            }
            .buttonStyle(DIPCardPressStyle())
            .accessibilityLabel(spokenLabel)
            .accessibilityValue(calendarValue)
            .accessibilityHint(Text("Opens the event page", bundle: .module))
            .accessibilityIdentifier("home.event.\(identifier)")
        }
        /// A joined event's photo is blurred under a light brand-purple wash; any other photo is shown as it is.
        @ViewBuilder private var cardArtwork: some View {
            if isJoined {
                artwork.blur(radius: 6, opaque: true)
                    .overlay(DIPTokens.Color.actionPrimary.swiftUIColor.opacity(0.3))
            } else {
                artwork
            }
        }
        /// White like the "going" chip, so it stands out on the blurred purple photo; the check carries the accent.
        private var joinedChip: some View {
            HStack(spacing: 4) {
                Image(systemName: "checkmark").font(.system(size: 11, weight: .bold))
                    .foregroundStyle(DIPTokens.Color.actionPrimary.swiftUIColor)
                Text(joinedText).font(DIPReferenceAssets.font("Inter-Regular", size: 14))
                    .lineLimit(1).minimumScaleFactor(0.6)
            }
            .foregroundStyle(.black)
            .dipFixedFrame(height: 22).padding(.horizontal, 8)
            .background(.white, in: Capsule())
            .accessibilityIdentifier("home.event.joined")
        }
    }

    /// The "going" count's pop-in on event cards: same spring as the faces, after them. Fade only with Reduce Motion.
    private struct GoingCountPopIn: ViewModifier {
        let delay: Double
        @Environment(\.accessibilityReduceMotion) private var reduceMotion
        @State private var shown = false
        func body(content: Content) -> some View {
            content
                .scaleEffect(shown || reduceMotion ? 1 : 0.4)
                .opacity(shown ? 1 : 0)
                .onAppear {
                    guard !shown else { return }
                    withAnimation(reduceMotion
                        ? .linear(duration: DIPMotion.reducedMotionDuration)
                        : DIPMotion.facePop.delay(delay)) { shown = true }
                }
        }
    }

    public enum DIPHomeTab: String, CaseIterable, Identifiable {
        case home = "Home"
        case rewards = "Rewards"
        case events = "My Events"
        case profile = "Profile"
        public var id: String { rawValue }
        /// Localized display name; `rawValue` stays the stable identifier.
        public var title: String {
            switch self {
            case .home: String(localized: "ds.tab.home", defaultValue: "Home", bundle: .module, comment: "Tab bar item: home")
            case .rewards:
                String(localized: "ds.tab.rewards", defaultValue: "Rewards", bundle: .module, comment: "Tab bar item: rewards")
            case .events:
                String(localized: "ds.tab.myEvents", defaultValue: "My Events", bundle: .module, comment: "Tab bar item: the member's events")
            case .profile:
                String(localized: "ds.tab.profile", defaultValue: "Profile", bundle: .module, comment: "Tab bar item: profile")
            }
        }
        var asset: String {
            switch self {
            case .home: "HeroiconsSolidHome"
            case .rewards: "HeroiconsOutlineGift"
            case .events: "HeroiconsOutlineCalendarCheck"
            case .profile: "HeroiconsOutlineUserCircle"
            }
        }
    }
    /// One persistent bar: the marker travels between tabs and action states fade above it.
    public struct DIPFloatingNavigation: View {
        let selected: DIPHomeTab
        let action: DIPBottomBarAction?
        let showsTabs: Bool
        /// The tabs shown, in order. Defaults to every tab; onboarding demos pass `[.home, .events, .profile]`.
        let tabs: [DIPHomeTab]
        let onSelect: (DIPHomeTab) -> Void
        let onAction: () -> Void
        @Environment(\.accessibilityReduceMotion) private var reduceMotion
        @Environment(\.dipProgressIndicatorStyle) private var progressStyle
        /// Marker position while a finger is dragging it; nil when it rests on the selected tab. Gesture state, so it
        /// also resets when the system cancels the drag (a cancelled drag never calls onEnded).
        @GestureState private var dragMarkerX: CGFloat?

        /// Root placement shared by every host of the one bar: centred `barCenterInset` above the
        /// screen's bottom edge (safe area ignored), `horizontalInset` from each side. Height is 80,
        /// so the bar's bottom edge sits `standardInsets.bottom` (21) above the screen edge.
        public static let barCenterInset: CGFloat = 61
        public static let horizontalInset: CGFloat = 20
        public static let height: CGFloat = 80
        public static let standardInsets = EdgeInsets(
            top: 0, leading: horizontalInset, bottom: barCenterInset - height / 2, trailing: horizontalInset)

        public init(selected: DIPHomeTab = .home, onSelect: @escaping (DIPHomeTab) -> Void) {
            self.init(selected: selected, action: nil, onSelect: onSelect)
        }

        public init(
            selected: DIPHomeTab = .home, action: DIPBottomBarAction?, showsTabs: Bool = true,
            tabs: [DIPHomeTab] = DIPHomeTab.allCases,
            onSelect: @escaping (DIPHomeTab) -> Void, onAction: @escaping () -> Void = {}
        ) {
            self.selected = selected
            self.action = action
            self.showsTabs = showsTabs
            self.tabs = tabs.isEmpty ? DIPHomeTab.allCases : tabs
            self.onSelect = onSelect
            self.onAction = onAction
        }

        private var selectedIndex: Int {
            tabs.firstIndex(of: selected) ?? 0
        }

        private func asset(for tab: DIPHomeTab, selected: Bool) -> String {
            switch tab {
            case .home: return selected ? "HeroiconsSolidHome" : "profile_HeroiconsOutlineHome"
            case .events:
                return selected ? "navigation_HeroiconsSolidCalendarCheck" : "HeroiconsOutlineCalendarCheck"
            case .profile:
                return selected ? "profile_HeroiconsSolidUserCircle" : "HeroiconsOutlineUserCircle"
            case .rewards:
                return selected ? "navigation_HeroiconsSolidGift" : "HeroiconsOutlineGift"
            }
        }

        /// Marker geometry shared with the Duo rail (`DIPTabMarkerTrack`): first and last slots sit 40 pt from the ends.
        private func track(width: CGFloat) -> DIPTabMarkerTrack {
            .floatingBar(width: width, count: tabs.count)
        }

        private func restingMarkerX(width: CGFloat) -> CGFloat {
            track(width: width).restingOrigin(index: selectedIndex)
        }

        /// The centre x of `tab`'s icon in a bar of `width`, measured from the bar's leading edge, using the same
        /// slot geometry the bar lays out (for callouts and pointers that aim at a tab). Nil if the tab isn't shown.
        public static func tabCenterX(
            _ tab: DIPHomeTab, tabs: [DIPHomeTab] = DIPHomeTab.allCases, width: CGFloat
        ) -> CGFloat? {
            guard let index = tabs.firstIndex(of: tab) else { return nil }
            return 40 + DIPTabMarkerTrack.floatingBar(width: width, count: tabs.count).step * CGFloat(index)
        }

        private func marker(width: CGFloat) -> some View {
            let x = dragMarkerX ?? restingMarkerX(width: width)
            return Circle().fill(.white)
                .frame(width: 60, height: 60)
                .offset(x: x, y: 10)
                // Follows the finger exactly while dragging, then settles with a spring.
                .animation(dragMarkerX == nil && !reduceMotion ? DIPMotion.marker : nil, value: x)
                .accessibilityHidden(true)
        }

        /// Dragging the marker selects each tab it crosses; releasing settles on the selected tab.
        private func dragGesture(width: CGFloat) -> some Gesture {
            let track = track(width: width)
            let tabs = self.tabs
            return DragGesture(minimumDistance: 6)
                .updating($dragMarkerX) { value, state, _ in state = track.origin(forFinger: value.location.x) }
                .onChanged { value in
                    let index = track.index(forOrigin: track.origin(forFinger: value.location.x))
                    if tabs[index] != selected { onSelect(tabs[index]) }
                }
                // A fast flick can lift off between two onChanged updates: the tab under the finger wins.
                .onEnded { value in
                    let index = track.index(forOrigin: track.origin(forFinger: value.location.x))
                    if tabs[index] != selected { onSelect(tabs[index]) }
                }
        }

        public var body: some View {
            GeometryReader { geometry in
                ZStack(alignment: .topLeading) {
                    Capsule().fill(DIPTokens.Color.navigationBackground.swiftUIColor)
                        .accessibilityHidden(true)
                    if showsTabs {
                        if reduceMotion {
                            marker(width: geometry.size.width)
                                .id(selected)
                                .transition(.opacity)
                        } else {
                            marker(width: geometry.size.width)
                        }
                        tabItems
                            .allowsHitTesting(action == nil)
                            .accessibilityHidden(action != nil)
                    }
                    if let action {
                        actionOverlay(action)
                            .transition(.opacity)
                            .zIndex(1)
                    }
                }
                .frame(width: geometry.size.width, height: 80)
                .clipShape(Capsule())
                .contentShape(Capsule())
                // High priority: once the finger drags, the tab button it started on no longer fires on release (a
                // button's touch area reaches the next tab, so a one-tab swipe used to snap back). Taps still reach it.
                .highPriorityGesture(
                    dragGesture(width: geometry.size.width),
                    including: action == nil && !reduceMotion && showsTabs ? .all : .subviews)
                .animation(DIPMotion.navigation(reduceMotion: reduceMotion), value: action)
                .animation(
                    reduceMotion ? DIPMotion.navigation(reduceMotion: true) : nil,
                    value: selected)
            }
            .frame(height: 80)
        }

        private var tabItems: some View {
            HStack(spacing: 0) {
                ForEach(tabs) { tab in
                    if tab != tabs.first { Spacer(minLength: 0) }
                    Button {
                        onSelect(tab)
                    } label: {
                        ZStack {
                            DIPReferenceAssets.image(asset(for: tab, selected: false)).resizable()
                                .opacity(selected == tab ? 0 : 1)
                            DIPReferenceAssets.image(asset(for: tab, selected: true)).resizable()
                                .opacity(selected == tab ? 1 : 0)
                        }
                        .frame(width: 30, height: 30)
                        .animation(DIPMotion.navigation(reduceMotion: reduceMotion), value: selected)
                        .accessibilityHidden(true)
                        .frame(width: 80, height: 80)
                        .contentShape(Rectangle())
                    }
                    .accessibilityLabel(tab.title)
                    .accessibilityIdentifier("home.tab.\(tab.id)")
                    .accessibilityAddTraits(tab == selected ? .isSelected : [])
                    .accessibilityHidden(action != nil)
                    .disabled(action != nil)
                }
            }
            .buttonStyle(.plain)
            .frame(height: 80)
        }

        private func actionColor(_ style: DIPBottomBarAction.Style) -> Color {
            switch style {
            case .standard: DIPTokens.Color.navigationBackground.swiftUIColor
            case .accent: DIPTokens.Color.actionPrimary.swiftUIColor
            case .complete: DIPTokens.Color.actionComplete.swiftUIColor
            }
        }

        /// Design-system asset by name, or an SF Symbol when the name starts with `system:` (utility flows such as
        /// the report sheet, which have no Heroicons asset yet).
        @ViewBuilder private func actionIcon(_ name: String) -> some View {
            if name.hasPrefix("system:") {
                Image(systemName: String(name.dropFirst("system:".count)))
                    .resizable().scaledToFit().padding(4).fontWeight(.regular)
                    .foregroundStyle(DIPTokens.Color.textPrimary.swiftUIColor)
            } else {
                DIPReferenceAssets.image(name).resizable()
            }
        }

        private func actionOverlay(_ action: DIPBottomBarAction) -> some View {
            Button {
                // Haptics mark commits, not navigation (DIPHaptics): Join, Save, Send… are felt; opening chat is not.
                if action.kind == .commit { DIPHaptics.commit() }
                onAction()
            } label: {
                ZStack {
                    Capsule().fill(actionColor(action.style))
                    HStack(spacing: 0) {
                        Text(action.title)
                            .font(DIPReferenceAssets.font("Figtree-Regular", size: 24))
                            // The complete/unavailable gray carries the reason (Activity full, cancelled): ink keeps it
                            // readable (white on #CCCCCC was 1.6:1). Purple and ink bars keep white text.
                            .foregroundStyle(action.style == .complete ? DIPTokens.Color.textPrimary.swiftUIColor.opacity(0.75) : .white)
                            .multilineTextAlignment(.center).lineLimit(2).minimumScaleFactor(0.4)
                            .padding(.horizontal, 16)
                            .frame(maxWidth: .infinity)
                            .id(action.title)
                            .transition(.opacity)
                        if let icon = action.icon {
                            // The affirmative state's affordance: a white circle that pops in at the trailing edge.
                            actionIcon(icon)
                                .frame(width: 30, height: 30)
                                .frame(width: 64, height: 64)
                                .background(.white, in: Circle())
                                .padding(.trailing, 8)
                                .transition(reduceMotion ? .opacity : .scale(scale: 0.3).combined(with: .opacity))
                                .accessibilityHidden(true)
                        } else if action.showsProgress {
                            // Work in flight: the progress indicator in the white icon circle (the affirmative
                            // state's slot, so nothing else moves). Reduce Motion: one still face, no loop.
                            DIPProgressIndicator(style: progressStyle, animated: !reduceMotion)
                                .frame(width: 64, height: 64)
                                .background(.white, in: Circle())
                                .padding(.trailing, 8)
                                .transition(reduceMotion ? .opacity : .scale(scale: 0.3).combined(with: .opacity))
                                .accessibilityHidden(true)
                        }
                    }
                    .animation(DIPMotion.affordance(reduceMotion: reduceMotion), value: action.icon)
                    .animation(DIPMotion.navigation(reduceMotion: reduceMotion), value: action.showsProgress)
                }
                .frame(maxWidth: .infinity)
                .frame(height: 80)
                .contentShape(Capsule())
            }
            .buttonStyle(DIPPressFeedbackStyle())
            .disabled(action.style == .complete)
            .accessibilityLabel(action.title)
            .accessibilityIdentifier(action.identifier)
            .accessibilityValue(action.value ?? "")
        }
    }

    #Preview("Event cards, team") {
        ScrollView(.horizontal) {
            HStack(spacing: 10) {
                DIPPhotoEventCard(
                    title: "Design Offsite", locality: "Tomorrow, 9:00 AM\nLawrenceville, PA", imageName: "EventCard",
                    avatars: ["AvatarRed", "AvatarTeal", "AvatarPink"], attendeeCount: 16, onSelect: {})
                    .teamOnly(true)
                DIPPhotoEventCard(
                    title: "Design Offsite", locality: "Tomorrow, 9:00 AM\nLawrenceville, PA", imageName: "EventCard1",
                    avatars: ["AvatarRed", "AvatarTeal", "AvatarPink"], attendeeCount: 16, onSelect: {})
                    .teamOnly(true).joined(true).calendarBadge(.busy)
                DIPPhotoEventCard(
                    title: "Platform Lunch", locality: "Fri, 12:00 PM\nPittsburgh, PA", imageName: "EventCard2",
                    avatars: [], attendeeCount: 0, onSelect: {})
                    .teamOnly(true).calendarBadge(.conflict)
                DIPPhotoEventCard(
                    title: "Board Games", locality: "Fri, 6:00 PM\nPittsburgh, PA", imageName: "EventCard",
                    avatars: ["AvatarRed", "AvatarTeal"], attendeeCount: 4, onSelect: {})
            }
            .padding(20)
        }
    }

    #Preview("Team chips, accessibility text") {
        VStack(alignment: .leading, spacing: 16) {
            DIPPhotoEventCard(
                title: "Design Offsite", locality: "Tomorrow, 9:00 AM\nLawrenceville, PA", imageName: "EventCard",
                avatars: ["AvatarRed", "AvatarTeal"], attendeeCount: 16, onSelect: {})
                .teamOnly(true).joined(true)
            DIPTeamChip(DIPTeamText.label(teamNames: ["Design", "Platform", "Ops"]), size: .header)
        }
        .padding(20)
        .environment(\.dynamicTypeSize, .accessibility3)
    }
#endif
