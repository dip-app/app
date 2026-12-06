import DIPCore
import DIPDesignSystem
import SwiftUI

/// "Preview weekly rewards", opened from the weekly challenge page: what a member can earn this week, at a glance,
/// with the member's points. Reads the same mock entries as the Rewards tab (`DIPRewardsMock`) and the same points
/// pill; nothing here is redeemable. "See all rewards", pinned to the bottom, is the way to the full Rewards tab.
struct DIPWeeklyRewardsPreviewSheet: View {
    let pointsDisplay: DIPPointsDisplay
    /// Same rule as the Rewards tab: the unlocked challenge reward is mock content, shown to fixture members only.
    let showsChallengeReward: Bool
    let onSeeAll: () -> Void
    let onClose: () -> Void

    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    private let isEmpty = MockLaunch.Flags.contains("--rewards-state=empty")

    private var ink: Color { DIPTokens.Color.textPrimary.swiftUIColor }

    /// This week's entries in the Rewards tab's order: the earned challenge reward, the raffle, then the discounts.
    private var entries: [DIPRewardEntry] {
        guard !isEmpty else { return [] }
        return (showsChallengeReward ? [DIPRewardsMock.challengeReward] : []) + [DIPRewardsMock.raffle] + DIPRewardsMock.discounts
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                header
                points.padding(.top, 18)
                if entries.isEmpty {
                    DIPEmptyState(
                        screen: "rewards-preview",
                        title: String(localized: "rewards.empty.title", defaultValue: "No rewards yet", comment: "Rewards: empty state title"),
                        message: String(localized: "rewards.empty.message", defaultValue: "Rewards and discounts will show up here.", comment: "Rewards: empty state message"))
                        .frame(maxWidth: .infinity)
                        .padding(.top, 24)
                } else {
                    // Room above each card for its bow, which rises above the lid.
                    VStack(spacing: 30) {
                        ForEach(entries) { row($0) }
                    }
                    .padding(.top, 34)
                }
                Text(String(localized: "rewards.preview.footnote", defaultValue: "Preview: rewards aren’t redeemable yet.", comment: "Weekly rewards preview sheet: footnote saying the rewards are mock content"))
                    .font(DIPReferenceAssets.font("Inter-Regular", size: 13, relativeTo: .footnote))
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity)
                    .multilineTextAlignment(.center)
                    .padding(.top, 20)
            }
            .padding(.horizontal, 24).padding(.top, 28).padding(.bottom, 24)
        }
        .scrollIndicators(.hidden)
        .safeAreaInset(edge: .bottom, spacing: 0) { bottomBar }
        .overlay(alignment: .topTrailing) {
            Button(action: onClose) {
                Image(systemName: "xmark").font(.system(size: 15, weight: .semibold)).foregroundStyle(.secondary).frame(width: 44, height: 44)
            }
            .accessibilityLabel(String(localized: "rewards.preview.close", defaultValue: "Close", comment: "Weekly rewards preview sheet: close button"))
            .accessibilityIdentifier("rewards.preview.close")
            .padding(8)
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("rewards.preview.sheet")
        // Accessibility text sizes do not fit half a screen: open full height, as the reward code sheet does.
        .presentationDetents(dynamicTypeSize.isAccessibilitySize ? [.large] : [.medium, .large])
        .presentationDragIndicator(.visible)
        .presentationBackground(.white)
        .preferredColorScheme(.light)
    }

    /// The sheet's one action is the shared bottom-bar pill (same component and size as "Add your entry" and the
    /// tab bar), pinned so the way to the full Rewards tab is visible at the medium detent too.
    private var bottomBar: some View {
        DIPFloatingNavigation(
            selected: .rewards,
            action: DIPBottomBarAction(
                title: String(localized: "rewards.preview.seeAll", defaultValue: "See all rewards", comment: "Weekly rewards preview sheet: button pinned to the bottom that opens the Rewards tab"),
                style: .accent, identifier: "rewards.preview.seeAll", kind: .navigate),
            showsTabs: false, onSelect: { _ in }, onAction: onSeeAll)
            .padding(.horizontal, DIPFloatingNavigation.horizontalInset)
            .padding(.top, 10).padding(.bottom, 10)
            .background(DIPTokens.Color.surfaceDefault.swiftUIColor)
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(String(localized: "rewards.preview.title", defaultValue: "This Week’s Rewards", comment: "Weekly rewards preview sheet title"))
                .font(DIPReferenceAssets.font("Figtree-Bold", size: 22, relativeTo: .title2))
                .foregroundStyle(ink)
                .accessibilityAddTraits(.isHeader)
            Text(String(localized: "rewards.preview.subtitle", defaultValue: "What you can earn this week", comment: "Weekly rewards preview sheet subtitle under the title"))
                .font(DIPReferenceAssets.font("Inter-Regular", size: 15, relativeTo: .subheadline))
                .foregroundStyle(ink.opacity(0.7))
        }
        .fixedSize(horizontal: false, vertical: true)
        // Clear of the close button.
        .padding(.trailing, 36)
    }

    /// "Your points" and the same outlined pill as the Rewards tab; the pill moves under the title at large text sizes.
    private var points: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 12) {
                pointsTitle
                Spacer(minLength: 8)
                DIPRewardsPointsPill(pointsDisplay: pointsDisplay).fixedSize()
            }
            VStack(alignment: .leading, spacing: 8) {
                pointsTitle
                DIPRewardsPointsPill(pointsDisplay: pointsDisplay).fixedSize()
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel(pointsDisplay.accessibilityLabel())
        .accessibilityIdentifier("rewards.preview.points")
    }

    private var pointsTitle: some View {
        Text("Your points")
            .font(DIPReferenceAssets.font("Figtree-Regular", size: 18, relativeTo: .headline))
            .foregroundStyle(ink)
            .fixedSize()
    }

    /// One reward on the same gift-box card as the Rewards tab, in a compact form: name, headline and its state
    /// (unlocked, raffle progress, or the discount on the lid tag).
    private func row(_ entry: DIPRewardEntry) -> some View {
        let dark = entry.style.usesDarkText
        let status = status(for: entry)
        return DIPGiftBoxCard(style: entry.style, tag: entry.badge) {
            VStack(alignment: .leading, spacing: 4) {
                Text(entry.title.uppercased())
                    .font(DIPReferenceAssets.font("FjallaOne-Regular", size: 20, relativeTo: .title3))
                    .tracking(0.3)
                Text(entry.subtitle)
                    .font(DIPReferenceAssets.font("Figtree-Bold", size: 15, relativeTo: .subheadline))
                if let status {
                    Label(status.text, systemImage: status.symbol)
                        .font(DIPReferenceAssets.font("Figtree-Bold", size: 13, relativeTo: .caption))
                        .padding(.top, 4)
                }
            }
            .foregroundStyle(dark ? ink : .white)
            .multilineTextAlignment(.leading)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, 20).padding(.top, DIPGiftBoxCard<EmptyView>.lidHeight + 10).padding(.bottom, 16)
            .frame(maxWidth: .infinity, alignment: .topLeading)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel([entry.title, entry.subtitle, entry.badge, status?.text].compactMap { $0 }.joined(separator: ". "))
        .accessibilityIdentifier("rewards.preview.entry.\(entry.id)")
    }

    private func status(for entry: DIPRewardEntry) -> (text: String, symbol: String)? {
        if entry.id == DIPRewardsMock.challengeReward.id {
            return (String(localized: "rewards.challenge.unlocked", defaultValue: "Unlocked", comment: "Rewards: outlined tag on a challenge reward the member has earned"), "lock.open.fill")
        }
        if entry.id == DIPRewardsMock.raffle.id {
            return (DIPRewardsMock.raffleRemainingText, "ticket.fill")
        }
        return nil
    }
}
