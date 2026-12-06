import DIPCore
import DIPDesignSystem
import SwiftUI

/// Read-only weekly-theme page, built on the event page layout (Figma 160:6357): window pill,
/// theme illustration on its accent, title, description, goal and reward, and how entries will
/// work. With a submission context (configured builds, Debug fixtures) it shows "Your entry" and the entry
/// sheet (F3); without one (standalone previews) it keeps the quiet "Submissions open soon" note. The
/// completed list stays hidden until it exists.
struct DIPChallengeDetailsScreen: View {
    let challenge: DIPChallengeDetail
    let onBack: () -> Void
    /// Opens the weekly rewards preview from the solid gift pill under Goal and Reward. nil hides it.
    var onPreviewRewards: (() -> Void)? = nil
    /// True once the member has unlocked this week's challenge reward: the gift pill then reads "View unlocked rewards"
    /// and the host opens the reward code instead of the preview.
    var rewardsUnlocked: Bool = false
    /// Injected so previews and tests control "now" (phase and calendar eligibility depend on it).
    var now: Date = Date()
    @Environment(\.eventCalendarAdder) private var calendarAdder
    @Environment(\.dipDuoOpen) private var duoOpen
    @State private var calendarResult: DIPCalendarAddResult?
    /// True while the calendar editor is up, so a second tap cannot present another one.
    @State private var isAddingToCalendar = false
    @Environment(\.challengeSubmissionContext) private var submissionContext
    @Environment(\.challengeEntryBar) private var entryBar
    @State private var submission: ChallengeSubmissionModel?
    @State private var showsEntrySheet = false

    var body: some View {
        ZStack(alignment: .top) {
            Color.white
            VStack(spacing: 0) {
                DIPDetailHeader(
                    timing: challenge.timing, widePill: true, identifierPrefix: "challenge", onBack: onBack,
                    // Pressable (solid) only while the window can still be added; otherwise the informational outline pill.
                    calendarLabel: challenge.canAddToCalendar(now: now) ? challenge.timing : nil,
                    calendarState: calendarResult == .added ? .added : (isAddingToCalendar ? .adding : .free(direct: false)),
                    onCalendar: addToCalendar,
                    showsCalendarIcon: challenge.startDate != nil)
                    .accessibilityElement(children: .contain)
                    .alert("Couldn’t add to calendar", isPresented: Binding(
                        get: { if case .failed = calendarResult { return true } else { return false } },
                        set: { if !$0 { calendarResult = nil } })) {
                        Button("OK", role: .cancel) {}
                    } message: {
                        if case .failed(let message) = calendarResult { Text(message) }
                    }
                ScrollView {
                    VStack(alignment: .leading, spacing: 10) {
                        hero
                        VStack(alignment: .leading, spacing: 20) {
                            VStack(alignment: .leading, spacing: 10) {
                                Text(challenge.title.uppercased())
                                    .font(DIPReferenceAssets.font("FjallaOne-Regular", size: 40, relativeTo: .largeTitle))
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                    .fixedSize(horizontal: false, vertical: true)
                                    .accessibilityAddTraits(.isHeader)
                                    .accessibilityIdentifier("challenge.title")
                                Text(challenge.description)
                                    .font(DIPReferenceAssets.font("Inter-Regular", size: 14))
                                    .lineSpacing(1.0566566)
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                    .fixedSize(horizontal: false, vertical: true)
                                    .accessibilityIdentifier("challenge.description")
                            }
                            .padding(.top, 10)
                            VStack(alignment: .leading, spacing: 10) {
                                facts
                                if let onPreviewRewards { previewRewardsPill(onPreviewRewards) }
                            }
                            infoCard
                            if let submission { DIPChallengeSubmissionSection(model: submission) }
                        }
                        .foregroundStyle(DIPTokens.Color.textPrimary.swiftUIColor)
                    }
                    .padding(.horizontal, 20)
                    .padding(.bottom, 130)
                }
                .scrollIndicators(.hidden).dipTopEdgeFade()
            }
            .padding(.bottom, 22)
        }
        .ignoresSafeArea()
        .preferredColorScheme(.light)
        .accessibilityElement(children: .contain)
        .task(id: challenge.id) { startSubmissions() }
        // The one entry action lives in the shared bottom bar; the page only publishes it (opening the sheet is
        // navigation, so it is silent).
        .onChange(of: submission?.pageBarAction, initial: true) { _, _ in publishEntryAction() }
        .onDisappear { entryBar?.clear(owner: challenge.id); submission?.stop(); submission = nil }
        .sheet(isPresented: $showsEntrySheet) {
            if let submission { DIPChallengeSubmissionSheet(model: submission).dipDuoSheetSizing(duoOpen) }
        }
    }

    private func addToCalendar() {
        guard !isAddingToCalendar, calendarResult != .added, let fields = challenge.calendarFields() else { return }
        isAddingToCalendar = true
        Task {
            defer { isAddingToCalendar = false }
            let result = await calendarAdder.add(fields)
            calendarResult = result
            if case .failed = result { DIPHaptics.failure() }
        }
    }

    private func publishEntryAction() {
        guard let entryBar else { return }
        guard let submission, let action = submission.pageBarAction else { entryBar.clear(owner: challenge.id); return }
        entryBar.set(action, owner: challenge.id) {
            submission.beginEditing()
            if let photo = submissionContext?.previewPhoto { submission.attachPreparedPhoto(photo) }
            showsEntrySheet = true
        }
    }

    /// One model per page appearance; read-only (no model) when there is no context or the theme has no numeric goal.
    private func startSubmissions() {
        guard submission == nil, let context = submissionContext, let goal = challenge.goal, goal > 0, let source = context.makeSource() else { return }
        let model = ChallengeSubmissionModel(challenge: challenge, goal: goal, scope: context.scope, source: source, clock: { now })
        submission = model
        model.start()
    }

    /// Same tinted card as the event page: how entries work and where the theme stands right now.
    private var infoCard: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(alignment: .top, spacing: 12) {
                Image(systemName: "info.circle").foregroundStyle(DIPTokens.Color.actionPrimary.swiftUIColor)
                    .frame(width: 24).padding(.top, 2).accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 4) {
                    Text("How it works").font(DIPReferenceAssets.font("Figtree-Bold", size: 16, relativeTo: .headline))
                        .accessibilityAddTraits(.isHeader)
                    Text(DIPChallengeText.howItWorks)
                        .font(DIPReferenceAssets.font("Inter-Regular", size: 14, relativeTo: .body))
                        .fixedSize(horizontal: false, vertical: true)
                        .accessibilityIdentifier("challenge.how")
                }
            }
            HStack(alignment: .top, spacing: 12) {
                Image(systemName: "clock").foregroundStyle(DIPTokens.Color.actionPrimary.swiftUIColor)
                    .frame(width: 24).accessibilityHidden(true)
                Text(challenge.statusNote(now: now, submissionsOpen: submissionContext != nil && challenge.goal != nil))
                    .font(DIPReferenceAssets.font("Inter-Regular", size: 14, relativeTo: .body))
                    .foregroundStyle(DIPTokens.Color.textPrimary.swiftUIColor)
                    .accessibilityIdentifier("challenge.submissions")
            }
        }
        .padding(18)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(DIPTokens.Color.actionPrimary.swiftUIColor.opacity(0.07), in: RoundedRectangle(cornerRadius: 20))
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("challenge.info")
    }

    @ViewBuilder private var hero: some View {
        if let image = challenge.image {
            DIPDetailHero(image: image, tags: challenge.tags, identifierPrefix: "challenge", artworkBackground: challenge.accent.fill)
                .accessibilityHidden(true)
        } else {
            // Unknown theme: accent only, never a photo or a placeholder face.
            RoundedRectangle(cornerRadius: DIPTokens.Radius.card).fill(challenge.accent.fill)
                .frame(height: 120)
                .accessibilityHidden(true)
                .accessibilityIdentifier("challenge.hero")
        }
    }

    @ViewBuilder private var facts: some View {
        let items = [(String(localized: "challenge.fact.goal", defaultValue: "Goal", comment: "Challenge page: label for the goal pill (VoiceOver reads Goal: value)"), challenge.goalText, "challenge.goal", "target"),
                     (String(localized: "challenge.fact.reward", defaultValue: "Reward", comment: "Challenge page: label for the reward pill (VoiceOver reads Reward: value)"), challenge.rewardText, "challenge.reward", "gift")]
            .compactMap { item in item.1.map { (item.0, $0, item.2, item.3) } }
        if !items.isEmpty {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 10) { ForEach(items, id: \.2) { fact($0) } }
                VStack(alignment: .leading, spacing: 10) { ForEach(items, id: \.2) { fact($0) } }
            }
        }
    }

    /// A real action, so the shared pill in its solid (pressable) style, with the gift icon, in the row under Goal and Reward.
    /// Before the reward is unlocked it previews this week's rewards; after, it opens the member's reward code.
    private func previewRewardsPill(_ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            DIPActionPill(
                title: rewardsUnlocked
                    ? String(localized: "challenge.viewUnlockedRewards", defaultValue: "View unlocked rewards", comment: "Challenge page: solid button under the goal and reward pills, once the member has unlocked the challenge reward; opens the reward code")
                    : String(localized: "challenge.previewRewards", defaultValue: "Preview weekly rewards", comment: "Challenge page: solid button under the goal and reward pills that opens a preview of this week’s rewards"),
                color: DIPTokens.Color.actionPrimary.swiftUIColor, style: .solid, iconLeading: true) {
                DIPReferenceAssets.image("HeroiconsOutlineGift").renderingMode(.template).resizable().scaledToFit()
                    .accessibilityHidden(true)
            }
        }
        .buttonStyle(DIPPressFeedbackStyle())
        .accessibilityHint(rewardsUnlocked
            ? String(localized: "challenge.viewUnlockedRewards.hint", defaultValue: "Shows your reward code", comment: "Challenge page: VoiceOver hint for the View unlocked rewards button")
            : String(localized: "challenge.previewRewards.hint", defaultValue: "Shows what you can earn this week", comment: "Challenge page: VoiceOver hint for the Preview weekly rewards button"))
        .accessibilityIdentifier(rewardsUnlocked ? "challenge.viewUnlockedRewards" : "challenge.previewRewards")
    }

    /// Goal and Reward are informational, so they use the shared pill in its outline (non-pressable) style.
    private func fact(_ item: (String, String, String, String)) -> some View {
        // Icon on the left and only the value as text; VoiceOver still hears "Goal: 3 workouts".
        DIPActionPill(title: item.1, color: DIPTokens.Color.actionPrimary.swiftUIColor, style: .outline, iconLeading: true) {
            Group {
                if item.3 == "gift" {
                    DIPReferenceAssets.image("HeroiconsOutlineGift").renderingMode(.template).resizable().scaledToFit()
                } else {
                    Image(systemName: item.3).resizable().scaledToFit()
                }
            }
            .accessibilityHidden(true)
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(item.0): \(item.1)")
        .accessibilityIdentifier(item.2)
    }
}
