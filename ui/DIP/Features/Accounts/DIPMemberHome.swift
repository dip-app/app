import DIPAccounts
import DIPContracts
import DIPCore
import DIPDesignSystem
import DIPMockData
import Foundation
import SwiftUI

/// Account-owned profile/catalog data with injected company event reads.
/// The app keys this host by UID/company so state cannot cross membership scopes.
@MainActor
struct DIPMemberHome: View {
    let context: MembershipContext
    /// Photo from the signed-in OAuth identity, used while the stored profile has none.
    let oauthPhotoURL: String
    let onSignOut: () async -> Void
    /// Queued event link target; opened once the shell is ready and the onboarding tour is not showing.
    private let deepLinkEventID: String?
    private let onDeepLinkHandled: ((String) -> Void)?
    private let deepLinkOpensChat: Bool
    private let deepLinkChallengeID: String?
    private let onChallengeLinkHandled: ((String) -> Void)?
    private let onJoined: (() -> Void)?
    @State private var editor: ProfileEditor
    @State private var catalog: InterestCatalog
    /// Company team catalog (names for team-only events), loaded once per account scope like the interest catalog.
    @State private var teams: TeamCatalog
    private let eventReadFactory: ((MembershipContext) -> MemberEventsRepository?)?
    private let participationFactory: (() -> (any ParticipationSource)?)?
    private let albumFactory: (() -> (any PhotoAlbumSource)?)?
    private let invitesFactory: ((MembershipContext) -> (any DIPInvitesRepository)?)?
    private let notificationsFactory: ((MembershipContext) -> (any DIPNotificationsRepository)?)?
    private let notificationPreferencesFactory: ((MembershipContext) -> (any DIPNotificationPreferencesRepository)?)?
    /// getRewardCodesV1 for live members; fixture members compute their reward codes on the device.
    private let rewardCodesFactory: (() -> (any DIPRewardCodesRepository)?)?
    /// Present only when the push client is enabled by flag (drives the notifications center's permission banner).
    private let pushPermission: PushPermissionControl?
    @State private var liveNotifications: (any DIPNotificationsRepository)?
    @State private var liveNotificationPreferences: (any DIPNotificationPreferencesRepository)?
    /// Created with the home (like the other live sources), so the shell never starts without it.
    @State private var liveInvites: (any DIPInvitesRepository)?
    @State private var liveEvents: MemberEventAppRepository?
    @State private var eventConfigurationError = false
    @State private var prototypeRepository: DIPMockRepository
    /// Onboarding tour (spec §2): first run for a uid without a finished record, and replay from Profile.
    private let onboarding: OnboardingTourSettings?
    /// Where bug reports go (Firebase when configured, the in-memory mock in unconfigured Debug builds). Nil: off.
    @State private var bugReporting: BugReportContext?
    private let bugReportSubmitter: (() -> (any BugReportSubmitting)?)?
    /// The Google session handed to the web admin portal (Profile > Admin portal, admins and organizers only).
    private let adminPortalSignIn: (@MainActor () -> AdminPortalSignIn?)?
    /// Calendar conflicts for this member (per-uid local records; feature-flagged). Created once with the home.
    @State private var calendar: DIPCalendarModel
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.dipTopInset) private var topInset
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var tour: OnboardingTourModel?
    @State private var tourInterests: OnboardingInterestsModel?
    @State private var replay: OnboardingTourModel?
    @State private var replayInterests: OnboardingInterestsModel?
    @State private var homeSurface: OnboardingHomeSurface?

    init(
        context: MembershipContext,
        repository: any AccountsRepository & InterestCatalogRepository,
        oauthPhotoURL: String = "",
        eventReadFactory: ((MembershipContext) -> MemberEventsRepository?)? = nil,
        participationFactory: (() -> (any ParticipationSource)?)? = nil,
        albumFactory: (() -> (any PhotoAlbumSource)?)? = nil,
        invitesFactory: ((MembershipContext) -> (any DIPInvitesRepository)?)? = nil,
        notificationsFactory: ((MembershipContext) -> (any DIPNotificationsRepository)?)? = nil,
        notificationPreferencesFactory: ((MembershipContext) -> (any DIPNotificationPreferencesRepository)?)? = nil,
        rewardCodesFactory: (() -> (any DIPRewardCodesRepository)?)? = nil,
        pushPermission: PushPermissionControl? = nil,
        mockSnapshot: DIPAppSnapshot? = nil,
        onboarding: OnboardingTourSettings? = nil,
        bugReportSubmitter: (() -> (any BugReportSubmitting)?)? = nil,
        adminPortalSignIn: (@MainActor () -> AdminPortalSignIn?)? = nil,
        deepLinkEventID: String? = nil,
        onDeepLinkHandled: ((String) -> Void)? = nil,
        deepLinkOpensChat: Bool = false,
        deepLinkChallengeID: String? = nil,
        onChallengeLinkHandled: ((String) -> Void)? = nil,
        onJoined: (() -> Void)? = nil,
        onSignOut: @escaping () async -> Void
    ) {
        self.onboarding = onboarding
        self.bugReportSubmitter = bugReportSubmitter
        self.adminPortalSignIn = adminPortalSignIn
        self.deepLinkEventID = deepLinkEventID
        self.onDeepLinkHandled = onDeepLinkHandled
        self.deepLinkOpensChat = deepLinkOpensChat
        self.deepLinkChallengeID = deepLinkChallengeID
        self.onChallengeLinkHandled = onChallengeLinkHandled
        self.onJoined = onJoined
        self.eventReadFactory = eventReadFactory
        self.participationFactory = participationFactory
        self.albumFactory = albumFactory
        self.invitesFactory = invitesFactory
        self.notificationsFactory = notificationsFactory
        self.notificationPreferencesFactory = notificationPreferencesFactory
        self.rewardCodesFactory = rewardCodesFactory
        self.pushPermission = pushPermission
        self.context = context
        self.oauthPhotoURL = oauthPhotoURL
        self.onSignOut = onSignOut
        // SwiftUI re-runs this init on every parent update. Everything with side effects (the calendar's observers, the
        // tour's stored defaults, live repositories) is built once per account scope and reused until the home goes away.
        let scope = HomeScope.obtain(context: context) {
            let live = eventReadFactory != nil
            var calendarModel = DIPCalendarModel.live(uid: context.uid)
            #if DEBUG
            if mockSnapshot != nil, let fake = DIPCalendarModel.fake(uid: context.uid) { calendarModel = fake }
            #endif
            let editor = ProfileEditor(context: context, repository: repository)
            var tour: OnboardingTourModel?
            var tourInterests: OnboardingInterestsModel?
            if let onboarding, onboarding.prepare(uid: context.uid) {
                tour = OnboardingTourModel(
                    mode: .firstRun, uid: context.uid, store: onboarding.store, configuration: onboarding.configuration,
                    announce: { AccessibilityNotification.Announcement($0).post() })
                tourInterests = OnboardingInterestsModel(editor: editor, uid: context.uid)
            }
            return HomeScope(
                editor: editor, catalog: InterestCatalog(repository: repository),
                teams: TeamCatalog(repository: repository as? any TeamCatalogRepository, companyID: context.companyID),
                calendar: calendarModel,
                prototypeRepository: DIPMockRepository(initialSnapshot: MemberProfileBridge.seed(
                    context: context, oauthPhotoURL: oauthPhotoURL, base: mockSnapshot ?? DIPMockFixtures.reference),
                    initialFailures: MockLaunch.shellFailures(), firstSnapshotDelay: MockLaunch.shellLoadDelay()),
                notifications: live ? notificationsFactory?(context) : nil,
                notificationPreferences: live ? notificationPreferencesFactory?(context) : nil,
                invites: live ? invitesFactory?(context) : nil, tour: tour, tourInterests: tourInterests)
        }
        _liveNotifications = State(initialValue: scope.notifications)
        _liveNotificationPreferences = State(initialValue: scope.notificationPreferences)
        _liveInvites = State(initialValue: scope.invites)
        _calendar = State(initialValue: scope.calendar)
        _editor = State(initialValue: scope.editor)
        _catalog = State(initialValue: scope.catalog)
        _teams = State(initialValue: scope.teams)
        _tour = State(initialValue: scope.tour)
        _tourInterests = State(initialValue: scope.tourInterests)
        _prototypeRepository = State(initialValue: scope.prototypeRepository)
    }

    var body: some View {
        ZStack {
            // The shell stays transparent until the window reveal starts uncovering it.
            shell
                .environment(\.bugReporting, bugReporting)
                .environment(\.dipCalendar, calendar)
                .environment(\.bugReportSuppressed, tour != nil || replay != nil)
                .opacity(tourCoversShell ? 0 : 1)
                .allowsHitTesting(tour == nil)
                .accessibilityHidden(tour != nil)
            if let tour {
                OnboardingTourView(model: tour, interests: tourInterests, firstName: firstName, you: you,
                                   onSignOut: { await signOut() })
                    .onAppear { tour.reportSurface(currentSurface); tour.onFinished = { self.tour = nil } }
                    .transition(.identity)
            }
        }
        .task {
            if bugReporting == nil, let submitter = bugReportSubmitter?() {
                bugReporting = BugReportContext.make(uid: context.uid, submitter: submitter)
            }
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { calendar.refreshAccess() }
        }
        .onChange(of: currentSurface) { _, surface in
            tour?.reportSurface(surface)
            replay?.reportSurface(surface)
        }
        .onChange(of: catalog.state, initial: true) { _, state in
            tourInterests?.updateCatalog(state)
            replayInterests?.updateCatalog(state)
        }
        .onChange(of: editor.profile) { _, _ in
            tourInterests?.receiveProfile()
            replayInterests?.receiveProfile()
        }
        .fullScreenCover(isPresented: Binding(get: { replay != nil }, set: { if !$0 { replay = nil } })) {
            if let replay {
                OnboardingTourView(model: replay, interests: replayInterests, firstName: firstName, you: you)
                    .presentationBackground(.clear)
            }
        }
    }

    private var shell: some View {
        Group {
            if eventReadFactory != nil {
                if let liveEvents { prototype(repository: liveEvents, live: true) }
                else if eventConfigurationError {
                    DIPEmptyState(
                        screen: "member-events-unavailable",
                        title: String(localized: "member.eventsUnavailable.title", defaultValue: "Events unavailable", comment: "Full-page error when the company's events cannot be set up for this account"),
                        message: String(localized: "member.eventsUnavailable.message", defaultValue: "Please sign out and try again.", comment: "Hint under Events unavailable"),
                        tone: .failure)
                    .padding(.horizontal, 20)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                } else {
                    DIPPageSkeleton(.tab, topInset: topInset, label: Text("Loading your company events", comment: "VoiceOver label while the company's events load after sign-in"))
                }
            } else { prototype(repository: prototypeRepository, live: false) }
        }
        // The boot skeleton cross-fades into the shell instead of a hard cut.
        .animation(DIPMotion.reveal(reduceMotion: reduceMotion), value: liveEvents != nil)
        .task {
            if liveEvents == nil, let eventReadFactory {
                if let reads = eventReadFactory(context) {
                    liveEvents = MemberEventAppRepository(reads: reads,
                        profile: MemberProfileBridge.profile(context: context, tags: [], oauthPhotoURL: oauthPhotoURL),
                        participation: participationFactory?(), albums: albumFactory?(),
                        chatAuthor: ChatAuthor(name: context.profile.displayName, avatarID: context.profile.avatarId))
                    liveEvents?.updateTeamAccess(role: context.membershipRole)
                } else { eventConfigurationError = true }
            }
            await catalog.load()
            liveEvents?.updateTagLabels(Dictionary(catalog.tags.map { ($0.id, $0.name) }, uniquingKeysWith: { first, _ in first }))
            await teams.load()
            liveEvents?.updateTeamNames(teams.names)
        }
        .onDisappear { liveEvents?.stop(); liveEvents = nil }
        .onChange(of: context.profile) { _, profile in
            editor.receive(context)
            liveEvents?.updateAuthor(ChatAuthor(name: profile.displayName, avatarID: profile.avatarId))
            liveEvents?.updateTeams(profile.teamIds ?? [])
        }
    }

    // MARK: Onboarding

    /// Sign out from Profile or the tour's first step. Nothing is wiped here: the app root wipes this account's
    /// device-local data (calendar records, queued reports, queued links, Debug tour record) when the session has
    /// really ended, so a sign-out that fails remotely can never leave a live session with its data already gone.
    private func signOut() async {
        await onSignOut()
    }

    /// True while the tour hides the shell completely (before its window reveal starts).
    private var tourCoversShell: Bool {
        guard let tour else { return false }
        switch tour.handoff {
        case .none, .waiting: return true
        case .revealing, .finished: return false
        }
    }

    private var firstName: String? {
        context.profile.displayName.split(separator: " ").first.map(String.init)
    }

    /// The member in the tour: the same portrait Profile shows (stored photo, then the OAuth photo), else
    /// their app-assigned avatar. Never initials.
    private var you: OnboardingYou {
        OnboardingYou(uid: context.uid,
                      photo: MemberProfileBridge.profile(context: context, tags: [], oauthPhotoURL: oauthPhotoURL).photo)
    }

    /// The shell's own surfaces; inside `DIPPrototypeApp` the app reports its surface instead (spec §3 H).
    private var currentSurface: OnboardingHomeSurface {
        if eventReadFactory != nil, liveEvents == nil {
            return eventConfigurationError ? .shellUnavailable : .shellLoading
        }
        return homeSurface ?? .activitiesLoading
    }

    /// "How DIP works" in Profile: the tour from B1 over Profile, never persisted (spec §2 Replay).
    private func startReplay() {
        guard let onboarding else { return }
        let model = OnboardingTourModel(
            mode: .replay, uid: context.uid, store: nil, configuration: onboarding.configuration,
            announce: { AccessibilityNotification.Announcement($0).post() })
        model.reportSurface(.ready)
        model.onFinished = {
            var transaction = Transaction(animation: nil)
            transaction.disablesAnimations = true
            withTransaction(transaction) { replay = nil; replayInterests = nil }
        }
        let interests = OnboardingInterestsModel(editor: editor, uid: context.uid)
        interests.updateCatalog(catalog.state)
        replayInterests = interests
        replay = model
    }

    private func prototype(repository: any DIPRepository, live: Bool) -> some View {
        DIPPrototypeApp(
            repository: repository, onSignOut: { await signOut() },
            accountProfile: MemberProfileBridge.profile(context: context, tags: catalog.tags, oauthPhotoURL: oauthPhotoURL),
            interestCatalogLoading: catalogIsLoading, interestCatalogError: catalogError,
            onRetryInterestCatalog: { Task { await catalog.load() } }, onProfileSave: saveProfile,
            eventReadsOnly: live, liveParticipation: live && liveEvents?.supportsParticipation == true, onEventOpened: live ? { liveEvents?.selectDetail($0) } : nil,
            onLoadMoreEvents: live && (liveEvents?.hasMore == true) ? { Task { await liveEvents?.loadMore() } } : nil,
            loadingMoreEvents: liveEvents?.isLoadingMore == true, eventPaginationError: liveEvents?.paginationError,
            onRefreshEvents: live ? { await liveEvents?.refresh() } : nil,
            onPhotoViewed: live ? { eventID, photoID in liveEvents?.selectPhoto(eventID: eventID, photoID: photoID) } : nil,
            onSurfaceChange: { homeSurface = $0 },
            onReplayTour: onboarding == nil ? nil : { startReplay() },
            // Held while the onboarding tour (or its replay) covers the shell.
            deepLinkEventID: tour == nil && replay == nil ? deepLinkEventID : nil,
            onDeepLinkHandled: onDeepLinkHandled, deepLinkOpensChat: deepLinkOpensChat,
            deepLinkChallengeID: tour == nil && replay == nil ? deepLinkChallengeID : nil, onChallengeLinkHandled: onChallengeLinkHandled,
            onJoined: onJoined,
            // Live members use the Firebase adapter; fixture members (unconfigured Debug) get fixture invitations.
            invitesRepository: live ? liveInvites : DIPPrototypeApp.fixtureInvites(),
            notificationsRepository: live ? liveNotifications : DIPPrototypeApp.fixtureNotifications(),
            notificationPreferencesRepository: live ? liveNotificationPreferences : DIPPrototypeApp.fixtureNotificationPreferences(),
            rewardCodesRepository: live ? rewardCodesFactory?() : nil,
            pushPermission: pushPermission,
            // Display only (the admin digest switch); the server re-checks the role before any admin email.
            isAdmin: context.membershipRole == .admin,
            // Display only, like the portal's own gate; the portal re-reads the server-owned role after sign-in.
            adminPortal: AdminPortalLauncher(role: context.membershipRole, makeSignIn: { [adminPortalSignIn] in adminPortalSignIn?() }))
    }

    private var catalogIsLoading: Bool {
        switch catalog.state {
        case .idle, .loading: true
        case .loaded, .failed: false
        }
    }

    private var catalogError: String? {
        if case .failed = catalog.state {
            return String(localized: "profile.interests.loadError", defaultValue: "Your interests couldn’t be loaded. Please try again.",
                          comment: "Error shown in the interest picker when the interest catalog fails to load")
        }
        return nil
    }

    private func saveProfile(_ edit: ProfileEdit) async throws {
        try await MemberProfileBridge.save(edit, editor: editor, uid: context.uid)
        // ProfileEditor acknowledges the command; membership observation remains the displayed source.
    }
}

/// What the member home builds once per (uid, company) scope. Cached so a parent re-init (or a container swap that
/// rebuilds the view) reuses it; evicted, and the calendar model invalidated, only when the session really ends
/// (`DIPApp.sessionEnded`), never on a transient disappear, so a live home never holds an invalidated model.
@MainActor final class HomeScope {
    let editor: ProfileEditor
    let catalog: InterestCatalog
    let teams: TeamCatalog
    let calendar: DIPCalendarModel
    let prototypeRepository: DIPMockRepository
    let notifications: (any DIPNotificationsRepository)?
    let notificationPreferences: (any DIPNotificationPreferencesRepository)?
    let invites: (any DIPInvitesRepository)?
    let tour: OnboardingTourModel?
    let tourInterests: OnboardingInterestsModel?

    init(editor: ProfileEditor, catalog: InterestCatalog, teams: TeamCatalog, calendar: DIPCalendarModel, prototypeRepository: DIPMockRepository,
         notifications: (any DIPNotificationsRepository)?, notificationPreferences: (any DIPNotificationPreferencesRepository)?,
         invites: (any DIPInvitesRepository)?, tour: OnboardingTourModel?, tourInterests: OnboardingInterestsModel?) {
        self.editor = editor; self.catalog = catalog; self.teams = teams; self.calendar = calendar; self.prototypeRepository = prototypeRepository
        self.notifications = notifications; self.notificationPreferences = notificationPreferences; self.invites = invites
        self.tour = tour; self.tourInterests = tourInterests
    }

    private static var cache: [String: HomeScope] = [:]
    private static func key(_ context: MembershipContext) -> String { context.uid + "|" + context.companyID }

    static func obtain(context: MembershipContext, make: () -> HomeScope) -> HomeScope {
        if let existing = cache[key(context)] { return existing }
        let scope = make()
        cache[key(context)] = scope
        return scope
    }

    /// Drops every scope of `uid` (all companies) when that account's session ends.
    static func evictAll(uid: String) {
        for key in cache.keys where key.hasPrefix(uid + "|") { cache.removeValue(forKey: key)?.calendar.invalidate() }
    }
}

/// Pure mapping between the existing account wire model and value-only presentation.
enum MemberProfileBridge {
    static func profile(context: MembershipContext, tags: [InterestTag], oauthPhotoURL: String = "") -> DIPProfile {
        let stored = context.profile
        var seen = Set<String>()
        let interests = tags.filter { seen.insert($0.id).inserted }
            .sorted { ($0.sortOrder, $0.name, $0.id) < ($1.sortOrder, $1.name, $1.id) }
            .map { DIPInterest(id: $0.id, name: $0.name, icon: $0.icon, sortOrder: $0.sortOrder) }
        // A stored portrait wins, then the OAuth photo. Absent both, use a neutral bundled character, never another person's fixture photo.
        // Only the large profile photo shows a real picture. Small avatars stay bundled characters.
        let photo = portrait(stored.photoURL) ?? portrait(oauthPhotoURL) ?? .generatedAvatar(userID: context.uid)
        // Small avatars never show the real photo: the app-assigned avatar, the same one everywhere.
        let avatar = MediaReference.generatedAvatar(userID: context.uid)
        return DIPProfile(
            id: context.uid, displayName: stored.displayName,
            department: stored.department, city: stored.city,
            interestTagIDs: stored.interestTagIds, interestCatalog: interests,
            photo: photo, avatar: avatar, favoriteMemories: [],
            jobTitle: stored.jobTitle, availability: stored.availability,
            travelRadiusMiles: stored.travelRadiusMiles, pointsBalance: stored.pointsBalance
        )
    }

    /// Saves one profile command through the uid-bound editor. Unchanged fields come from
    /// `editor.profile`, which already includes this editor's acknowledged saves, so a second
    /// save made before the membership listener catches up cannot revert the first.
    @MainActor static func save(_ edit: ProfileEdit, editor: ProfileEditor, uid: String) async throws {
        guard editor.uid == uid else { throw AccountsFailure.unauthenticated }
        guard !editor.isSaving else { throw AccountsFailure.unavailable }
        editor.draft = edits(edit, preserving: editor.profile)
        guard await editor.save() else { throw editor.saveError ?? AccountsFailure.unknown }
    }

    static func seed(context: MembershipContext, oauthPhotoURL: String = "", base: DIPAppSnapshot = DIPMockFixtures.reference) -> DIPAppSnapshot {
        var snapshot = base
        snapshot.profile = profile(context: context, tags: [], oauthPhotoURL: oauthPhotoURL)
        snapshot.home.profileAvatar = snapshot.profile.avatar
        // Fixture content written "by the member" (chat review) follows the signed-in identity.
        let old = base.profile.id, new = snapshot.profile.id
        if old != new {
            for (id, list) in snapshot.messages {
                snapshot.messages[id] = list.map { var m = $0; if m.authorID == old { m.authorID = new; m.authorAvatar = snapshot.profile.avatar; m.authorName = snapshot.profile.displayName }; return m }
            }
            for (id, album) in snapshot.albums {
                snapshot.albums[id]?.photos = album.photos.map { var p = $0; if p.uploaderID == old { p.uploaderID = new }; return p }
            }
            for (id, list) in snapshot.chatReactions {
                snapshot.chatReactions[id] = list.map { var r = $0; if r.userID == old { r.userID = new }; return r }
            }
        }
        return snapshot
    }

    static func edits(_ edit: ProfileEdit, preserving stored: AppUser) -> EditableProfile {
        var result = EditableProfile(stored)
        result.department = edit.department
        result.city = edit.city
        result.interestTagIds = edit.interestTagIDs
        if let jobTitle = edit.jobTitle { result.jobTitle = jobTitle }
        if let availability = edit.availability { result.availability = availability }
        if let radius = edit.travelRadiusMiles { result.travelRadiusMiles = radius }
        return result
    }

    private static func portrait(_ value: String) -> MediaReference? {
        guard let url = URL(string: value.trimmingCharacters(in: .whitespacesAndNewlines)),
              ["https", "http"].contains(url.scheme?.lowercased() ?? ""),
              let host = url.host, !host.isEmpty else { return nil }
        return .remote(url)
    }
}
