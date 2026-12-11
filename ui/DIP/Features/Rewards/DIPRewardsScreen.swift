import DIPCore
import DIPDesignSystem
import DIPMockData
import SwiftUI
import UIKit

/// Rewards tab, following the Figma Rewards frame (76:7200): the raffle entry (progress built into it), then
/// "Discounted Experiences". The ticket-shaped cards are replaced by solid gift-box cards with a small
/// bow. The Strava card opens the member's code; the others are not live yet and say so.
struct DIPRewardsScreen: View {
    let unreadCount: Int
    let profileAvatar: MediaReference
    private let showsBottomBar: Bool
    let onSelectTab: (DIPHomeTab) -> Void
    let onNotifications: () -> Void
    let onProfile: () -> Void
    /// The points pill: the member's real balance, or the design's mock 520 for fixture profiles.
    private let pointsDisplay: DIPPointsDisplay
    /// Whether the unlocked challenge reward card shows (every member today; false hides it, e.g. in previews).
    private let showsChallengeReward: Bool
    /// The member whose reward codes are shown (the fallback code is derived from it).
    private let memberID: String
    /// getRewardCodesV1 and redeemRewardV1 for live members; nil computes the code on the device and keeps redemptions for
    /// the app session (fixtures, previews).
    private let rewardCodes: (any DIPRewardCodesRepository)?

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var notice: DIPRewardEntry?
    /// A discount card whose code sheet is open (only cards with a reward code, today Strava).
    @State private var codeEntry: DIPRewardEntry?
    /// The challenge reward's unlock beat: the lock opens and the "Unlocked" tag settles in shortly after the page appears.
    @State private var rewardUnlocked = false
    @State private var showsCode = false
    /// The member's redemption of the challenge reward, once loaded or made: the tag then reads "Redeemed".
    @State private var challengeRedemption: DIPRewardRedemption?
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
            Text(String(localized: "rewards.comingSoon", defaultValue: "Coming soon.", comment: "Rewards: message of the alert for a reward that cannot be entered or redeemed yet"))
        }
        .sheet(item: $codeEntry) { entry in
            DIPRewardCodeSheet(entry: entry, memberID: memberID, repository: rewardCodes,
                               onClose: { codeEntry = nil }, onRedeemed: { _ in })
        }
    }

    // MARK: Challenge reward

    /// "Challenge reward": the promo's purple card with an outlined (informational) "Unlocked" tag and one solid
    /// "Show code" button. Showing the code is navigation (a sheet), so it is silent; copying it is the action. Opening
    /// the code redeems the reward (once, saved per member); afterwards the tag reads "Redeemed" and Show code opens the
    /// same code.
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
        .task(id: memberID) { await loadChallengeRedemption() }
        .sheet(isPresented: $showsCode, onDismiss: { Task { await loadChallengeRedemption() } }) {
            DIPRewardCodeSheet(entry: entry, memberID: memberID, repository: rewardCodes,
                               onClose: { showsCode = false }, onRedeemed: { markRedeemed($0) })
        }
    }

    /// The member's saved redemption, so the tag is right on launch and after the code sheet closes. A failed read keeps
    /// what is shown.
    private func loadChallengeRedemption() async {
        let repository: any DIPRewardCodesRepository = rewardCodes ?? DIPMockRewardCodesRepository(uid: memberID)
        guard let redemptions = try? await repository.redemptions(),
              let redemption = redemptions[DIPRewardsMock.challengeReward.id] else { return }
        markRedeemed(redemption)
    }

    private func markRedeemed(_ redemption: DIPRewardRedemption) {
        guard redemption.rewardID == DIPRewardsMock.challengeReward.id, challengeRedemption != redemption else { return }
        withAnimation(DIPMotion.stateChange(reduceMotion: reduceMotion)) { challengeRedemption = redemption }
    }

    /// Outlined = informational. The lock opens as the tag settles in; once the member has redeemed the reward the tag
    /// reads "Redeemed" with a check.
    private var unlockedTag: some View {
        let redeemed = challengeRedemption != nil
        return HStack(spacing: 5) {
            Image(systemName: redeemed ? "checkmark" : rewardUnlocked ? "lock.open.fill" : "lock.fill")
                .font(.system(size: 11, weight: .bold))
                .contentTransition(.symbolEffect(.replace))
                .accessibilityHidden(true)
            Text(redeemed
                 ? String(localized: "rewards.challenge.redeemed", defaultValue: "Redeemed", comment: "Rewards: outlined tag on a challenge reward the member has already redeemed")
                 : String(localized: "rewards.challenge.unlocked", defaultValue: "Unlocked", comment: "Rewards: outlined tag on a challenge reward the member has earned"))
                .font(DIPReferenceAssets.font("Figtree-Bold", size: 13, relativeTo: .caption))
                .contentTransition(.opacity)
        }
        .padding(.horizontal, 10).frame(minHeight: 26)
        .overlay(Capsule().strokeBorder(.white, lineWidth: 1.5))
        .opacity(rewardUnlocked ? 1 : 0)
        .scaleEffect(rewardUnlocked || reduceMotion ? 1 : 0.6)
        .fixedSize()
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier(redeemed ? "rewards.challenge.redeemed" : "rewards.challenge.unlocked")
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
        return Button { if entry.hasCode { codeEntry = entry } else { notice = entry } } label: {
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

/// The member's code for the reward, large and copyable. Opening it redeems the reward: it shows the code computed on
/// the device at once, redeems in the background (redeemRewardV1, or the session's on-device store when there is no
/// repository) and then shows the saved redemption's code, which is the same value, with its date. A failed redeem keeps
/// the local code and Copy code, with a quiet line to try again. The Rewards tab's "Show code" and the challenge page's
/// "View unlocked rewards" both open it.
struct DIPRewardCodeSheet: View {
    let entry: DIPRewardEntry
    let memberID: String
    let repository: (any DIPRewardCodesRepository)?
    let onClose: () -> Void
    /// Called with the saved redemption (the first redeem or the earlier one).
    let onRedeemed: (DIPRewardRedemption) -> Void
    @State private var code: String
    @State private var redemption: DIPRewardRedemption?
    @State private var redeemFailed = false
    @State private var redeeming = false
    @State private var copied = false
    /// Counts copies; each one replays the ticket's pop and the check's bounce.
    @State private var copies = 0
    @State private var appeared = false
    /// The content's height with the room for the bottom bar; zero until the first layout.
    @State private var contentHeight: CGFloat = 0
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    init(entry: DIPRewardEntry, memberID: String, repository: (any DIPRewardCodesRepository)?,
         onClose: @escaping () -> Void, onRedeemed: @escaping (DIPRewardRedemption) -> Void = { _ in }) {
        self.entry = entry
        self.memberID = memberID
        self.repository = repository
        self.onClose = onClose
        self.onRedeemed = onRedeemed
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
            ticket
            if redeemFailed { redeemError } else { redeemedDate }
        }
        .padding(.horizontal, 24)
        // The code and the date stay clear of the bottom bar.
        .padding(.bottom, DIPSheetBottomBar.clearance)
        // The sheet is as tall as this content.
        .fixedSize(horizontal: false, vertical: !dynamicTypeSize.isAccessibilitySize)
        .onGeometryChange(for: CGFloat.self, of: { $0.size.height }, action: { contentHeight = $0 })
        // A zero minimum keeps the content at the top: the bar's room reaches past the sheet's bottom safe area.
        .frame(minHeight: 0, maxHeight: .infinity, alignment: .top)
        // Copying is the sheet's main action, so it is the shared bottom-bar pill in the bar's usual place.
        .overlay(alignment: .bottom) {
            DIPSheetBottomBar(
                action: DIPBottomBarAction(
                    title: copied
                        ? String(localized: "rewards.code.copied", defaultValue: "Copied", comment: "Rewards code sheet: confirmation after copying the code")
                        : String(localized: "rewards.code.copy", defaultValue: "Copy code", comment: "Rewards code sheet: button that copies the code"),
                    style: .accent, identifier: "rewards.code.copy",
                    // The turning member faces at rest; a check once copied.
                    icon: copied ? "system:checkmark" : nil, showsProgress: !copied,
                    // Silent in the bar: the copy plays its own success haptic below.
                    kind: .navigate),
                selected: .rewards, onAction: copy)
        }
        .task { await redeem() }
        .onAppear {
            withAnimation(reduceMotion ? nil : .spring(response: 0.45, dampingFraction: 0.62).delay(0.08)) { appeared = true }
        }
        .overlay(alignment: .topTrailing) {
            Button(action: onClose) {
                Image(systemName: "xmark").font(.system(size: 15, weight: .semibold)).foregroundStyle(.secondary).frame(width: 44, height: 44)
            }
            .accessibilityLabel(String(localized: "rewards.code.close", defaultValue: "Close", comment: "Rewards code sheet: close button"))
            .accessibilityIdentifier("rewards.code.close")
            .padding(8)
        }
        .presentationDetents([detent])
        .presentationDragIndicator(.visible)
        // Solid sheet: the code must read clearly over the bright cards behind it.
        .presentationBackground(.white)
        .preferredColorScheme(.light)
    }

    /// As tall as the content. Accessibility text sizes open full height (the code and Copy button were pushed out of a
    /// short sheet).
    private var detent: PresentationDetent {
        if dynamicTypeSize.isAccessibilitySize { return .large }
        return contentHeight > 0 ? DIPSheetBottomBar.detent(contentHeight: contentHeight) : .medium
    }

    /// The code on a ticket. It springs in with a slight tilt when the sheet opens; each copy pops it, its dashed
    /// edge turns solid and a check bounces in. Reduce Motion keeps the colour change and drops the movement.
    private var ticket: some View {
        let accent = DIPTokens.Color.actionPrimary.swiftUIColor
        return Text(code)
            .font(.system(size: 28, weight: .bold, design: .monospaced))
            .tracking(2)
            .textSelection(.enabled)
            .padding(.vertical, 18).frame(maxWidth: .infinity)
            .background(accent.opacity(copied ? 0.08 : 0), in: RoundedRectangle(cornerRadius: 18))
            .overlay(
                RoundedRectangle(cornerRadius: 18)
                    .strokeBorder(accent, style: StrokeStyle(lineWidth: 2, dash: copied ? [] : [6, 5])))
            .overlay(alignment: .topTrailing) {
                if copied {
                    Image(systemName: "checkmark.circle.fill")
                        .font(.system(size: 26, weight: .bold))
                        .foregroundStyle(.white, accent)
                        .symbolEffect(.bounce, value: copies)
                        .offset(x: 10, y: -10)
                        .transition(.scale.combined(with: .opacity))
                        .accessibilityHidden(true)
                }
            }
            .keyframeAnimator(initialValue: TicketPose(), trigger: copies) { content, pose in
                content.scaleEffect(pose.scale).rotationEffect(.degrees(pose.angle))
            } keyframes: { _ in
                KeyframeTrack(\.scale) {
                    SpringKeyframe(reduceMotion ? 1 : 1.07, duration: 0.14)
                    SpringKeyframe(1, duration: 0.4, spring: .bouncy)
                }
                KeyframeTrack(\.angle) {
                    CubicKeyframe(reduceMotion ? 0 : -3, duration: 0.1)
                    CubicKeyframe(reduceMotion ? 0 : 2.5, duration: 0.12)
                    SpringKeyframe(0, duration: 0.3, spring: .bouncy)
                }
            }
            .scaleEffect(appeared ? 1 : 0.9)
            .rotationEffect(.degrees(appeared ? 0 : -4))
            .opacity(appeared ? 1 : 0)
            .accessibilityLabel(code.map(String.init).joined(separator: " "))
            .accessibilityIdentifier("rewards.code.value")
    }

    /// "Redeemed <date>.", once the redemption is saved. Its line is kept free before that, so the sheet does not resize.
    private var redeemedDate: some View {
        let date = (redemption?.redeemedAt ?? Date()).formatted(date: .abbreviated, time: .omitted)
        return Text(String(localized: "rewards.code.redeemedOn", defaultValue: "Redeemed \(date).", comment: "Rewards code sheet: footnote once the reward is redeemed; %@ = redemption date"))
            .font(DIPReferenceAssets.font("Inter-Regular", size: 13, relativeTo: .footnote))
            .foregroundStyle(.secondary)
            .multilineTextAlignment(.center)
            .fixedSize(horizontal: false, vertical: true)
            .opacity(redemption == nil ? 0 : 1)
            .accessibilityHidden(redemption == nil)
            .accessibilityIdentifier("rewards.code.redeemed")
    }

    /// Quiet: the code stays usable, so the failure is one line with a text button, not an alert.
    private var redeemError: some View {
        HStack(spacing: 6) {
            Text(String(localized: "rewards.code.redeemFailed", defaultValue: "Couldn’t save this redemption.", comment: "Rewards code sheet: one-line note when redeeming the reward failed; the code can still be copied"))
                .foregroundStyle(.secondary)
            Button(String(localized: "rewards.code.retry", defaultValue: "Try again", comment: "Rewards code sheet: text button that retries redeeming the reward")) {
                Task { await redeem() }
            }
            .foregroundStyle(DIPTokens.Color.actionPrimary.swiftUIColor)
            .disabled(redeeming)
            .accessibilityIdentifier("rewards.code.retry")
        }
        .font(DIPReferenceAssets.font("Inter-Regular", size: 13, relativeTo: .footnote))
        .multilineTextAlignment(.center)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("rewards.code.redeemError")
        .transition(.opacity)
    }

    /// Redeems once per member and reward; the server answers the earlier redemption on later opens. Fixture members
    /// (no repository) redeem in the session's on-device store.
    private func redeem() async {
        guard !redeeming else { return }
        redeeming = true
        defer { redeeming = false }
        let source: any DIPRewardCodesRepository = repository ?? DIPMockRewardCodesRepository(uid: memberID)
        do {
            let saved = try await source.redeem(rewardID: entry.id)
            withAnimation(DIPMotion.stateChange(reduceMotion: reduceMotion)) {
                if saved.code != code { code = saved.code }
                redemption = saved
                redeemFailed = false
            }
            onRedeemed(saved)
        } catch is CancellationError {
            return
        } catch {
            guard !Task.isCancelled else { return }
            withAnimation(DIPMotion.stateChange(reduceMotion: reduceMotion)) { redeemFailed = true }
        }
    }

    private func copy() {
        UIPasteboard.general.string = code
        DIPHaptics.success()
        withAnimation(DIPMotion.stateChange(reduceMotion: reduceMotion)) { copied = true }
        copies += 1
        AccessibilityNotification.Announcement(String(localized: "rewards.code.copied", defaultValue: "Copied", comment: "Rewards code sheet: confirmation after copying the code")).post()
    }

    private struct TicketPose { var scale: CGFloat = 1; var angle: Double = 0 }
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
