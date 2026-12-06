import DIPCore
import DIPDesignSystem
import SwiftUI
import UIKit

/// Rewards tab, following the Figma Rewards frame (76:7200): the raffle entry (progress built into it), then
/// "Discounted Experiences". The ticket-shaped cards are replaced by solid gift-box cards with a small
/// bow. Mock-backed (V2-S03 stretch): entries are local and selecting one only shows a notice.
struct DIPRewardsScreen: View {
    let unreadCount: Int
    let profileAvatar: MediaReference
    private let showsBottomBar: Bool
    let onSelectTab: (DIPHomeTab) -> Void
    let onNotifications: () -> Void
    let onProfile: () -> Void
    /// The points pill: the member's real balance, or the design's mock 520 for fixture profiles.
    private let pointsDisplay: DIPPointsDisplay
    /// The unlocked challenge reward is mock content; only fixture (non-live) members see it, so a real member is never
    /// told they unlocked something they did not earn.
    private let showsChallengeReward: Bool
    /// The member whose reward codes are shown (the fallback code is derived from it).
    private let memberID: String
    /// getRewardCodesV1 for live members; nil computes the code on the device (fixtures, previews).
    private let rewardCodes: (any DIPRewardCodesRepository)?

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var notice: DIPRewardEntry?
    /// The challenge reward's unlock beat: the lock opens and the "Unlocked" tag settles in shortly after the page appears.
    @State private var rewardUnlocked = false
    @State private var showsCode = false
    private let isEmpty: Bool

    init(
        unreadCount: Int, profileAvatar: MediaReference, showsBottomBar: Bool = true,
        onSelectTab: @escaping (DIPHomeTab) -> Void, onNotifications: @escaping () -> Void, onProfile: @escaping () -> Void,
        pointsDisplay: DIPPointsDisplay = .balance(520), memberID: String = "preview-member",
        rewardCodes: (any DIPRewardCodesRepository)? = nil, showsChallengeReward: Bool = true
    ) {
        self.pointsDisplay = pointsDisplay
        self.memberID = memberID
        self.rewardCodes = rewardCodes
        self.showsChallengeReward = showsChallengeReward
        self.unreadCount = unreadCount
        self.profileAvatar = profileAvatar
        self.showsBottomBar = showsBottomBar
        self.onSelectTab = onSelectTab
        self.onNotifications = onNotifications
        self.onProfile = onProfile
        // `--rewards-state=empty` is for design review only.
        isEmpty = MockLaunch.Flags.contains("--rewards-state=empty")
    }

    /// "Your points" with the balance as an outlined (informational, not pressable) pill on the right. The
    /// page is mock-backed, so fixture profiles without a real balance show the design's 520. While loading the
    /// pill is a skeleton of the same size; unavailable shows a dash; a cached value offline carries a wifi.slash.
    private var balancePill: some View {
        VStack(alignment: .leading, spacing: 12) {
            // Side by side while both fit; at large text sizes the pill moves under the title instead of truncating.
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 12) {
                    balanceTitle
                    Spacer(minLength: 8)
                    balanceValue
                }
                VStack(alignment: .leading, spacing: 8) {
                    balanceTitle
                    balanceValue
                }
            }
            .accessibilityElement(children: .combine)
            .accessibilityLabel(pointsDisplay.accessibilityLabel())
            .accessibilityIdentifier("rewards.balance")
            if pointsDisplay.showsZeroNudge { zeroNudge }
        }
        .animation(DIPMotion.navigation(reduceMotion: reduceMotion), value: pointsDisplay.showsZeroNudge)
    }

    private var balanceTitle: some View {
        Text("Your points")
            .font(DIPReferenceAssets.font("Figtree-Regular", size: Metrics.subtitle))
            .foregroundStyle(ink)
            .fixedSize()
            .accessibilityAddTraits(.isHeader)
    }

    private var balanceValue: some View {
        DIPRewardsPointsPill(pointsDisplay: pointsDisplay)
            .fixedSize()
            .animation(DIPMotion.navigation(reduceMotion: reduceMotion), value: pointsDisplay)
    }

    /// A confirmed zero balance: one line on how to earn the first points and the one pressable way there.
    private var zeroNudge: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Join an event to earn your first points.")
                .font(DIPReferenceAssets.font("Inter-Regular", size: Metrics.body, relativeTo: .subheadline))
                .foregroundStyle(ink.opacity(0.7))
                .fixedSize(horizontal: false, vertical: true)
            DIPButton(String(localized: "rewards.zero.action", defaultValue: "Find an event", comment: "Rewards: button under the zero-points nudge that goes to Home")) { onSelectTab(.home) }
                .accessibilityIdentifier("rewards.zero.action")
        }
        .padding(16)
        .background(DIPTokens.Color.surfaceMuted.swiftUIColor, in: RoundedRectangle(cornerRadius: DIPTokens.Radius.card))
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("rewards.zero")
        .transition(.opacity)
    }

    /// Type sizes from the Rewards frame.
    private enum Metrics {
        static let title: CGFloat = 26, subtitle: CGFloat = 18, body: CGFloat = 14, inset: CGFloat = 20
    }

    @Environment(\.dipDuoOpen) private var duoOpen
    /// Duo display whose tabs are in the sensor-column rail: no floating bar to keep clear of.
    @Environment(\.dipDuoTabsInRail) private var tabsInRail

    private var ink: Color { DIPTokens.Color.textPrimary.swiftUIColor }

    var body: some View {
        GeometryReader { geometry in
            ZStack(alignment: .top) {
                DIPTokens.Color.surfaceDefault.swiftUIColor
                VStack(spacing: 0) {
                    DIPTabHeader(
                        title: String(localized: "rewards.title", defaultValue: "Rewards", comment: "Rewards tab header title"), unreadCount: unreadCount,
                        profileAvatar: { DIPMedia(profileAvatar) },
                        onNotifications: onNotifications, onProfile: onProfile
                    )
                    ScrollView {
                        VStack(alignment: .leading, spacing: 0) {
                            if !(duoOpen && !isEmpty) { balancePill.padding(.bottom, 16) }
                            if isEmpty {
                                DIPEmptyState(
                                    screen: "rewards", title: String(localized: "rewards.empty.title", defaultValue: "No rewards yet", comment: "Rewards: empty state title"),
                                    message: String(localized: "rewards.empty.message", defaultValue: "Rewards and discounts will show up here.", comment: "Rewards: empty state message"),
                                    // One next step: the zero-points nudge above already offers Find an event.
                                    actionTitle: pointsDisplay.showsZeroNudge ? nil : String(localized: "rewards.empty.action", defaultValue: "Find an event", comment: "Rewards: empty state button that goes to Home")) { onSelectTab(.home) }
                                    .frame(maxWidth: .infinity)
                            } else if duoOpen {
                                // Open Duo: points and the raffle on the left, the discounts beside them, instead of one
                                // long column. The negative inset lifts the discounts to the points row (bows stay visible).
                                HStack(alignment: .top, spacing: 24) {
                                    VStack(alignment: .leading, spacing: 0) {
                                        balancePill.padding(.bottom, 16)
                                        if showsChallengeReward { challengeRewardSection }
                                        raffleSection
                                    }
                                    .frame(maxWidth: .infinity, alignment: .top)
                                    discountSection.padding(.top, -26).frame(maxWidth: .infinity, alignment: .top)
                                }
                            } else {
                                if showsChallengeReward { challengeRewardSection }
                                raffleSection
                                discountSection
                            }
                        }
                        .padding(.horizontal, 20).padding(.top, 14).padding(.bottom, DIPDuoPaneLayout.bottomClearance(open: duoOpen || tabsInRail))
                    }
                    .scrollIndicators(.hidden).dipTopEdgeFade()
                    .accessibilityIdentifier("rewards.content")
                }
                if showsBottomBar {
                    DIPFloatingNavigation(selected: .rewards, onSelect: onSelectTab)
                        .padding(.horizontal, 20)
                        .position(x: geometry.size.width / 2, y: geometry.size.height - 61)
                }
            }
            .clipped()
        }
        .ignoresSafeArea()
        .preferredColorScheme(.light)
        .alert(notice?.title ?? String(localized: "rewards.title", defaultValue: "Rewards", comment: "Rewards tab header title"), isPresented: Binding(get: { notice != nil }, set: { if !$0 { notice = nil } })) {
            Button("OK") { notice = nil }
        } message: {
            Text("This is a mock preview. Entering and redeeming are not connected yet.")
        }
    }

    // MARK: Challenge reward

    /// "Challenge reward": the promo's purple card with an outlined (informational) "Unlocked" tag and one solid
    /// "Show code" button. Showing the code is navigation (a sheet), so it is silent; copying it is the action.
    private var challengeRewardSection: some View {
        let entry = DIPRewardsMock.challengeReward
        return VStack(alignment: .leading, spacing: 10) {
            Text(String(localized: "rewards.challenge.eyebrow", defaultValue: "Challenge reward", comment: "Rewards: small heading above the reward earned by finishing the weekly challenge"))
                .font(DIPReferenceAssets.font("Figtree-Bold", size: Metrics.body, relativeTo: .subheadline))
                .foregroundStyle(ink.opacity(0.7))
                .accessibilityAddTraits(.isHeader)
                .padding(.top, 26)
            DIPGiftBoxCard(style: entry.style) {
                VStack(alignment: .leading, spacing: 0) {
                    HStack(alignment: .firstTextBaseline) {
                        Text(entry.title.uppercased())
                            .font(DIPReferenceAssets.font("FjallaOne-Regular", size: Metrics.title, relativeTo: .title))
                            .tracking(0.3)
                        Spacer(minLength: 8)
                        unlockedTag
                    }
                    Text(entry.subtitle)
                        .font(DIPReferenceAssets.font("Figtree-Bold", size: Metrics.subtitle, relativeTo: .headline))
                        .padding(.top, 6)
                    Text(entry.body)
                        .font(DIPReferenceAssets.font("Inter-Regular", size: Metrics.body, relativeTo: .subheadline))
                        .lineSpacing(6)
                        .opacity(0.9)
                        .fixedSize(horizontal: false, vertical: true)
                        .padding(.top, 12)
                    Button { showsCode = true } label: {
                        Text(String(localized: "rewards.challenge.showCode", defaultValue: "Show code", comment: "Rewards: solid button on the unlocked challenge reward that opens its code"))
                            .font(DIPReferenceAssets.font("Figtree-Bold", size: 16, relativeTo: .body))
                            .foregroundStyle(DIPTokens.Color.actionPrimary.swiftUIColor)
                            .frame(maxWidth: .infinity, minHeight: 48)
                            .background(.white, in: Capsule())
                            .contentShape(Capsule())
                    }
                    .buttonStyle(DIPPressFeedbackStyle())
                    .padding(.top, 16)
                    .accessibilityIdentifier("rewards.challenge.showCode")
                }
                .foregroundStyle(.white)
                .multilineTextAlignment(.leading)
                .padding(.horizontal, Metrics.inset).padding(.top, DIPGiftBoxCard<EmptyView>.lidHeight + 12).padding(.bottom, 20)
                .frame(maxWidth: .infinity, alignment: .topLeading)
            }
            .scaleEffect(rewardUnlocked || reduceMotion ? 1 : 0.96)
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("rewards.entry.\(entry.id)")
        }
        .task {
            guard !rewardUnlocked else { return }
            if !reduceMotion { try? await Task.sleep(for: .milliseconds(350)) }
            withAnimation(DIPMotion.stateChange(reduceMotion: reduceMotion)) { rewardUnlocked = true }
        }
        .sheet(isPresented: $showsCode) {
            DIPRewardCodeSheet(entry: entry, memberID: memberID, repository: rewardCodes) { showsCode = false }
        }
    }

    /// Outlined = informational. The lock opens as the tag settles in.
    private var unlockedTag: some View {
        HStack(spacing: 5) {
            Image(systemName: rewardUnlocked ? "lock.open.fill" : "lock.fill")
                .font(.system(size: 11, weight: .bold))
                .contentTransition(.symbolEffect(.replace))
                .accessibilityHidden(true)
            Text(String(localized: "rewards.challenge.unlocked", defaultValue: "Unlocked", comment: "Rewards: outlined tag on a challenge reward the member has earned"))
                .font(DIPReferenceAssets.font("Figtree-Bold", size: 13, relativeTo: .caption))
        }
        .padding(.horizontal, 10).frame(minHeight: 26)
        .overlay(Capsule().strokeBorder(.white, lineWidth: 1.5))
        .opacity(rewardUnlocked ? 1 : 0)
        .scaleEffect(rewardUnlocked || reduceMotion ? 1 : 0.6)
        .fixedSize()
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("rewards.challenge.unlocked")
    }

    // MARK: Raffle

    private var raffleSection: some View {
        entryCard(DIPRewardsMock.raffle, progress: true).padding(.top, 26)
    }

    // MARK: Discounts

    private var discountSection: some View {
        VStack(alignment: .leading, spacing: 0) {
            VStack(spacing: 36) {
                ForEach(DIPRewardsMock.discounts) { entryCard($0) }
            }
        }
        .padding(.top, 40)
    }

    /// Same content geometry as the ticket (38 pt text inset, 20 pt title, bold subtitle, 14 pt body),
    /// on a gift-box card instead of the notched ticket shape.
    private func entryCard(_ entry: DIPRewardEntry, progress: Bool = false) -> some View {
        let dark = entry.style.usesDarkText
        return Button { notice = entry } label: {
            DIPGiftBoxCard(style: entry.style, tag: entry.badge) {
                VStack(alignment: .leading, spacing: 0) {
                    Text(entry.title.uppercased())
                        .font(DIPReferenceAssets.font("FjallaOne-Regular", size: Metrics.title, relativeTo: .title))
                        .tracking(0.3)
                        .foregroundStyle(dark ? ink : .white)
                    Text(entry.subtitle)
                        .font(DIPReferenceAssets.font("Figtree-Bold", size: Metrics.subtitle, relativeTo: .headline))
                        .foregroundStyle(dark ? ink : .white)
                        .padding(.top, 6)
                    Text(entry.body)
                        .font(DIPReferenceAssets.font("Inter-Regular", size: Metrics.body, relativeTo: .subheadline))
                        .lineSpacing(6)
                        .foregroundStyle(dark ? ink.opacity(0.7) : .white.opacity(0.9))
                        .fixedSize(horizontal: false, vertical: true)
                        .padding(.top, 12)
                    if progress { raffleMeter.padding(.top, 16) }
                }
                .multilineTextAlignment(.leading)
                .padding(.horizontal, Metrics.inset).padding(.top, DIPGiftBoxCard<EmptyView>.lidHeight + 12).padding(.bottom, 20)
                .frame(maxWidth: .infinity, minHeight: progress ? 190 : 168, alignment: .topLeading)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(DIPGiftPressStyle())
        .accessibilityLabel("\(entry.title). \(entry.subtitle). \(entry.body)")
        .accessibilityIdentifier("rewards.entry.\(entry.id)")
    }

    /// Raffle progress built into the card: three segments and one short line.
    private var raffleMeter: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 3) {
                ForEach(0..<DIPRewardsMock.raffleNeeded, id: \.self) { index in
                    Capsule().fill(ink.opacity(index < DIPRewardsMock.raffleAttended ? 1 : 0.15)).frame(height: 8)
                }
            }
            Text(DIPRewardsMock.raffleRemainingText)
                .font(DIPReferenceAssets.font("Figtree-Regular", size: Metrics.body, relativeTo: .subheadline).weight(.semibold))
                .foregroundStyle(ink)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(DIPRewardsMock.raffleAttended) of \(DIPRewardsMock.raffleNeeded) events attended. \(DIPRewardsMock.raffleRemainingText)")
    }
}

/// The points balance as an outlined (informational, not pressable) pill, shared by the Rewards page and the weekly
/// rewards preview. While loading it is a skeleton of the same size; unavailable shows a dash; a cached value offline
/// carries a wifi.slash.
struct DIPRewardsPointsPill: View {
    let pointsDisplay: DIPPointsDisplay

    var body: some View {
        switch pointsDisplay {
        case .loading:
            DIPSkeleton(cornerRadius: -1).frame(width: 92, height: 36)
        case .unavailable:
            pill { Text("—").font(DIPReferenceAssets.font("Figtree-Regular", size: 16)) }
        case .balance(let balance):
            pill { balanceLabel(balance) }
        case .stale(let balance):
            pill {
                Image(systemName: "wifi.slash").font(.system(size: 12)).accessibilityHidden(true)
                balanceLabel(balance)
            }
        }
    }

    private func balanceLabel(_ balance: Int) -> some View {
        HStack(spacing: 6) {
            Image(systemName: "star.fill").font(.system(size: 13)).accessibilityHidden(true)
            Text(DIPPointsFormat.balance(balance))
                .font(DIPReferenceAssets.font("Figtree-Regular", size: 16))
                .contentTransition(.numericText(value: Double(balance)))
        }
    }

    private func pill<Content: View>(@ViewBuilder _ content: () -> Content) -> some View {
        HStack(spacing: 6) { content() }
            .foregroundStyle(DIPTokens.Color.actionPrimary.swiftUIColor)
            .padding(.horizontal, 14).padding(.vertical, 6).frame(minHeight: 36)
            .overlay(Capsule().strokeBorder(DIPTokens.Color.actionPrimary.swiftUIColor, lineWidth: 2))
    }
}

/// The member's code for the reward, large and copyable. It shows the code computed on the device at once and then the
/// server's (getRewardCodesV1), which is the same value; a failed call keeps the local one.
private struct DIPRewardCodeSheet: View {
    let entry: DIPRewardEntry
    let memberID: String
    let repository: (any DIPRewardCodesRepository)?
    let onClose: () -> Void
    @State private var code: String
    @State private var copied = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    init(entry: DIPRewardEntry, memberID: String, repository: (any DIPRewardCodesRepository)?, onClose: @escaping () -> Void) {
        self.entry = entry
        self.memberID = memberID
        self.repository = repository
        self.onClose = onClose
        _code = State(initialValue: DIPRewardCode.code(rewardID: entry.id, uid: memberID))
    }

    var body: some View {
        VStack(spacing: 18) {
            Text(entry.title)
                .font(DIPReferenceAssets.font("Figtree-Bold", size: 22, relativeTo: .title2))
                .accessibilityAddTraits(.isHeader)
                .padding(.top, 28)
            if let trademark = entry.trademark {
                Text(trademark)
                    .font(DIPReferenceAssets.font("Inter-Regular", size: 12, relativeTo: .caption))
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityIdentifier("rewards.code.trademark")
            } else {
                Text(entry.subtitle)
                    .font(DIPReferenceAssets.font("Inter-Regular", size: 15, relativeTo: .body))
                    .foregroundStyle(.secondary)
            }
            Text(code)
                .font(.system(size: 28, weight: .bold, design: .monospaced))
                .tracking(2)
                .textSelection(.enabled)
                .padding(.vertical, 18).frame(maxWidth: .infinity)
                .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(DIPTokens.Color.actionPrimary.swiftUIColor, style: StrokeStyle(lineWidth: 2, dash: [6, 5])))
                .accessibilityLabel(code.map(String.init).joined(separator: " "))
                .accessibilityIdentifier("rewards.code.value")
            Button {
                UIPasteboard.general.string = code
                DIPHaptics.success()
                withAnimation(DIPMotion.stateChange(reduceMotion: reduceMotion)) { copied = true }
                AccessibilityNotification.Announcement(String(localized: "rewards.code.copied", defaultValue: "Copied", comment: "Rewards code sheet: confirmation after copying the code")).post()
            } label: {
                Label(copied ? String(localized: "rewards.code.copied", defaultValue: "Copied", comment: "Rewards code sheet: confirmation after copying the code")
                             : String(localized: "rewards.code.copy", defaultValue: "Copy code", comment: "Rewards code sheet: button that copies the code"),
                      systemImage: copied ? "checkmark" : "doc.on.doc")
                    .font(DIPReferenceAssets.font("Figtree-Bold", size: 16, relativeTo: .body))
                    .foregroundStyle(.white)
                    .frame(maxWidth: .infinity, minHeight: 50)
                    .background(DIPTokens.Color.actionPrimary.swiftUIColor, in: Capsule())
                    .contentShape(Capsule())
            }
            .buttonStyle(DIPPressFeedbackStyle())
            .accessibilityIdentifier("rewards.code.copy")
            Text(String(localized: "rewards.code.preview", defaultValue: "Preview: reward codes aren’t connected yet.", comment: "Rewards code sheet: footnote saying the code is a mock"))
                .font(DIPReferenceAssets.font("Inter-Regular", size: 13, relativeTo: .footnote))
                .foregroundStyle(.secondary)
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 24)
        .task {
            let resolved = await DIPRewardCode.resolve(rewardID: entry.id, uid: memberID, repository: repository)
            if resolved != code { code = resolved }
        }
        .overlay(alignment: .topTrailing) {
            Button(action: onClose) {
                Image(systemName: "xmark").font(.system(size: 15, weight: .semibold)).foregroundStyle(.secondary).frame(width: 44, height: 44)
            }
            .accessibilityLabel(String(localized: "rewards.code.close", defaultValue: "Close", comment: "Rewards code sheet: close button"))
            .accessibilityIdentifier("rewards.code.close")
            .padding(8)
        }
        // Accessibility text sizes do not fit half a screen (the code and Copy button were pushed out): open full height.
        .presentationDetents(dynamicTypeSize.isAccessibilitySize ? [.large] : [.medium])
        .presentationDragIndicator(.visible)
        // Solid sheet: the code must read clearly over the bright cards behind it.
        .presentationBackground(.white)
        .preferredColorScheme(.light)
    }
}

/// Press feedback for the gift cards: the card press (`DIPCardPressStyle`) scale and timing; the lid shape has no
/// rounded rectangle to tint, so Reduce Motion dims the card instead of scaling it.
private struct DIPGiftPressStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View { Pressed(configuration: configuration) }

    private struct Pressed: View {
        let configuration: ButtonStyleConfiguration
        @Environment(\.accessibilityReduceMotion) private var reduceMotion
        var body: some View {
            configuration.label
                .scaleEffect(configuration.isPressed && !reduceMotion ? 0.985 : 1)
                .opacity(configuration.isPressed && reduceMotion ? 0.85 : 1)
                .animation(DIPMotion.press(reduceMotion: reduceMotion), value: configuration.isPressed)
        }
    }
}
