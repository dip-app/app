import DIPAccounts
import DIPContracts
import Foundation

/// In-memory `AccountsRepository` for previews, tests and Debug builds without Firebase
/// configuration. "Continue with Google" signs in as `googleAccount` (nil = not configured)
/// and mimics resolveMembershipV1's domain rules closely enough to click through
/// onboarding. It is not evidence about Firebase behavior.
@MainActor
final class PreviewAccountsRepository: AccountsRepository, InterestCatalogRepository, TeamCatalogRepository, MemberLocaleRepository {
    static let companiesByDomain = ["example.invalid": "company-demo"]
    static let personalDomains: Set<String> = ["gmail.com", "icloud.com", "outlook.com", "yahoo.com"]

    private let googleAccount: String?
    private let delay: Duration
    private var signedInEmail: String?
    private var profiles: [String: AppUser] = [:]
    private var continuation: AsyncStream<AccountObservation>.Continuation?

    init(
        googleAccount: String? = "new@example.invalid", signedInEmail: String? = nil,
        delay: Duration = .milliseconds(600)
    ) {
        self.googleAccount = googleAccount
        self.signedInEmail = signedInEmail
        self.delay = delay
        profiles[Self.uid(for: "member@example.invalid")] = Self.profile(
            email: "member@example.invalid", name: "Sam Rivera", companyId: "company-demo")
        // The mock member is on the Design team, so its team-only fixture events are theirs to see.
        profiles[Self.uid(for: "member@example.invalid")]?.teamIds = [Self.memberTeamID]
        // `--mock-organizer`: an organizer of the same company, who uses the app as a full member (#374).
        profiles[Self.uid(for: Self.organizerEmail)] = Self.profile(
            email: Self.organizerEmail, name: "Alex Morgan", companyId: "company-demo", role: "organizer")
        #if DEBUG
        // `--mock-member-teams=team-platform` (design review): put the mock member on other teams (empty = none), to see
        // team-only events from outside their teams.
        if let teams = MockLaunch.Flags.value(of: "--mock-member-teams=") {
            profiles[Self.uid(for: "member@example.invalid")]?.teamIds = teams.split(separator: ",").map(String.init)
        }
        // `--ad2-climbing` (commercial captures): the member follows Outdoors and Fitness, so Home shows the interest chips.
        if MockLaunch.Flags.contains("--ad2-climbing") {
            profiles[Self.uid(for: "member@example.invalid")]?.interestTagIds = ["tag-outdoors", "tag-fitness", "tag-exploring"]
        }
        #endif
    }

    func observations() -> AsyncStream<AccountObservation> {
        AsyncStream { continuation in
            self.continuation = continuation
            self.publish()
        }
    }

    func signInWithGoogle() async throws {
        guard let googleAccount else { throw AccountsFailure.notConfigured }
        try await pause()
        signedInEmail = googleAccount
        publish()
    }

    func signOut() async throws {
        signedInEmail = nil
        publish()
    }

    func refreshIdentity() async throws {
        guard signedInEmail != nil else { throw AccountsFailure.unauthenticated }
        publish()
    }

    func resolveMembership() async throws -> ResolveMembershipResponse {
        guard let email = signedInEmail else { throw AccountsFailure.unauthenticated }
        try await pause()
        let domain = String(email.split(separator: "@").last ?? "").lowercased()
        guard !Self.personalDomains.contains(domain) else { throw AccountsFailure.personalEmailDomain }
        guard let companyId = Self.companiesByDomain[domain] else { throw AccountsFailure.noCompanyForDomain }
        let uid = Self.uid(for: email)
        if let existing = profiles[uid], existing.companyId != companyId { throw AccountsFailure.membershipConflict }
        let profile = profiles[uid] ?? Self.profile(email: email, name: Self.name(for: email), companyId: companyId)
        profiles[uid] = profile
        // Like the real listener, membership arrives shortly after the acknowledgement.
        Task { @MainActor [weak self] in
            guard let self else { return }
            try? await self.pause()
            self.publish()
        }
        return .init(contractVersion: 1, companyId: companyId, role: profile.role)
    }

    func updateProfile(uid: String, _ profile: EditableProfile) async throws {
        guard let email = signedInEmail, Self.uid(for: email) == uid, let stored = profiles[uid] else {
            throw AccountsFailure.unauthenticated
        }
        try profile.validate()
        try await pause()
        profiles[uid] = profile.applied(to: stored)
        publish()
    }

    /// Languages sent through `setMyLocale`, newest last (tests and previews only).
    private(set) var localeCalls: [MemberLanguage] = []

    /// Mirrors setMyLocaleV1: merges the locale into the signed-in member's profile and publishes it like the listener.
    func setMyLocale(_ language: MemberLanguage) async throws {
        guard let email = signedInEmail, let stored = profiles[Self.uid(for: email)] else { throw AccountsFailure.unauthenticated }
        localeCalls.append(language)
        var updated = stored
        updated.locale = language.rawValue
        profiles[Self.uid(for: email)] = updated
        publish()
    }

    /// Synthetic catalog shaped like `tags/{tagId}`; ids are not real Firestore ids.
    static let interestCatalog: [InterestTag] = [
        .init(id: "tag-fitness", name: "Fitness", icon: "🏋️", sortOrder: 1),
        .init(id: "tag-outdoors", name: "Outdoors", icon: "🥾", sortOrder: 2),
        .init(id: "tag-exploring", name: "Exploring", icon: "🧭", sortOrder: 3),
        .init(id: "tag-food", name: "Food & Drink", icon: "🍜", sortOrder: 4),
        .init(id: "tag-arts", name: "Crafting", icon: "🎨", sortOrder: 5),
        .init(id: "tag-games", name: "Games", icon: "🎲", sortOrder: 6),
        .init(id: "tag-music", name: "Music", icon: "🎵", sortOrder: 7),
        .init(id: "tag-learning", name: "Learning", icon: "📚", sortOrder: 8),
        .init(id: "tag-volunteering", name: "Volunteering", icon: "🤝", sortOrder: 9),
        .init(id: "tag-wellness", name: "Wellness", icon: "🧘", sortOrder: 10),
    ]

    func interestTags() async throws -> [InterestTag] {
        guard signedInEmail != nil else { throw AccountsFailure.unauthenticated }
        try await pause()
        return Self.interestCatalog
    }

    /// Synthetic team catalog shaped like `companies/{c}/teams/{teamId}` (same ids as the DIPMockData fixtures).
    static let teamCatalog: [TeamTag] = [
        .init(id: "team-design", name: "Design"),
        .init(id: "team-platform", name: "Platform"),
        .init(id: "team-growth", name: "Growth"),
    ]
    static let memberTeamID = "team-design"

    func teams(companyID: String) async throws -> [TeamTag] {
        guard let email = signedInEmail, profiles[Self.uid(for: email)]?.companyId == companyID else { throw AccountsFailure.unauthenticated }
        try await pause()
        return Self.teamCatalog
    }

    private func publish() {
        guard let email = signedInEmail else {
            continuation?.yield(.identity(nil))
            return
        }
        let uid = Self.uid(for: email)
        continuation?.yield(.identity(AccountIdentity(uid: uid, isEmailVerified: true)))
        continuation?.yield(.profile(uid: uid, profiles[uid]))
    }

    private func pause() async throws {
        if delay > .zero { try await Task.sleep(for: delay) }
    }

    static let organizerEmail = "organizer@example.invalid"
    private static func uid(for email: String) -> String { "preview-" + email.lowercased() }
    /// Realistic synthetic names, as Google would supply (no real people).
    private static func name(for email: String) -> String {
        let names = ["new@example.invalid": "Jordan Lee", "pat@gmail.com": "Pat Kim", "pat@unknown.test": "Pat Kim"]
        return names[email.lowercased()] ?? "Sam Rivera"
    }
    private static func profile(email: String, name: String, companyId: String, role: String = "member") -> AppUser {
        AppUser(id: uid(for: email), companyId: companyId, displayName: name, email: email, photoURL: "", avatarId: "",
                department: "", jobTitle: "", city: "", role: role, interestTagIds: [], travelRadiusMiles: 20,
                availability: [], friendIds: [], favoritePhotoIds: [], pointsBalance: 0,
                createdAt: Date(timeIntervalSince1970: 0))
    }
}
