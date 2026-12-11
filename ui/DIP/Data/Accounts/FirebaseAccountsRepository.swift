import Foundation
import CoreFoundation
import DIPAccounts
import DIPContracts
@preconcurrency import FirebaseAuth
@preconcurrency import FirebaseCore
@preconcurrency import FirebaseFirestore
@preconcurrency import FirebaseFunctions
@preconcurrency import GoogleSignIn
import UIKit

/// Inject configured SDK instances after emulator routing, before creating listeners.
/// The Functions instance MUST be Functions.functions(region: FirebaseAccountsRepository.region).
@MainActor final class FirebaseAccountsRepository: AccountsRepository {
    static let region = "us-central1"
    private let auth: Auth
    private let firestore: Firestore
    private let functions: Functions
    private var observation: ObservationLease?
    init(auth: Auth, firestore: Firestore, functions: Functions) {
        self.auth = auth; self.firestore = firestore; self.functions = functions
    }
    func observations() -> AsyncStream<AccountObservation> {
        observation?.cancel()
        let lease = ObservationLease(auth: auth, firestore: firestore)
        observation = lease
        return AsyncStream { continuation in
            lease.start(continuation)
            continuation.onTermination = { _ in Task { @MainActor in lease.cancel() } }
        }
    }
    /// ADR 0007: Google is the only V1 sign-in. Uses the iOS client ID from the
    /// configured FirebaseApp (GoogleService-Info.plist); no ID is embedded in source.
    func signInWithGoogle() async throws {
        guard let clientID = FirebaseApp.app()?.options.clientID, !clientID.isEmpty else { throw AccountsFailure.notConfigured }
        guard let presenter = Self.topViewController() else { throw AccountsFailure.unknown }
        GIDSignIn.sharedInstance.configuration = GIDConfiguration(clientID: clientID)
        do {
            let result = try await GIDSignIn.sharedInstance.signIn(withPresenting: presenter)
            guard let idToken = result.user.idToken?.tokenString else { throw AccountsFailure.unknown }
            let credential = GoogleAuthProvider.credential(withIDToken: idToken, accessToken: result.user.accessToken.tokenString)
            _ = try await auth.signIn(with: credential)
        } catch { throw Self.failure(error) }
    }
    func signOut() async throws {
        // Immediately end Firestore visibility, independently of the Auth callback.
        observation?.clearProfile()
        GIDSignIn.sharedInstance.signOut()
        do { try auth.signOut() } catch { throw Self.failure(error) }
    }
    func refreshIdentity() async throws {
        guard let user = auth.currentUser else { throw AccountsFailure.unauthenticated }
        let uid = user.uid
        do {
            try await user.reload()
            _ = try await user.getIDToken(forcingRefresh: true)
            guard auth.currentUser?.uid == uid else { throw AccountsFailure.unauthenticated }
            observation?.refresh()
        } catch { throw Self.failure(error) }
    }
    func resolveMembership() async throws -> ResolveMembershipResponse {
        guard auth.currentUser != nil else { throw AccountsFailure.unauthenticated }
        do {
            let data = try JSONSerialization.jsonObject(with: JSONEncoder().encode(ResolveMembershipRequest(contractVersion: 1)))
            let result = try await functions.httpsCallable("resolveMembershipV1").call(data)
            let response = try JSONDecoder().decode(ResolveMembershipResponse.self, from: JSONSerialization.data(withJSONObject: result.data))
            return try response.validated()
        } catch { throw Self.failure(error) }
    }
    func updateProfile(uid: String, _ profile: EditableProfile) async throws {
        guard let user = auth.currentUser, user.isEmailVerified, user.uid == uid else { throw AccountsFailure.unauthenticated }
        let fields = try profile.validatedFields()
        do { try await firestore.collection("users").document(user.uid).updateData(fields) }
        catch { throw Self.failure(error) }
    }
    nonisolated static func failure(_ error: Error) -> AccountsFailure {
        if let failure = error as? AccountsFailure { return failure }
        let error = error as NSError
        if error.domain == GIDSignInError.errorDomain {
            return error.code == GIDSignInError.Code.canceled.rawValue ? .cancelled : .unknown
        }
        if error.domain == AuthErrorDomain {
            switch AuthErrorCode(rawValue: error.code) {
            case .webContextCancelled: return .cancelled
            case .networkError: return .unavailable
            case .tooManyRequests: return .rateLimited
            case .invalidCredential, .userDisabled, .accountExistsWithDifferentCredential: return .permissionDenied
            default: return .unknown
            }
        }
        if error.domain == FunctionsErrorDomain {
            // resolveMembershipV1 sends a stable `reason` in details (ADR 0007).
            let details = error.userInfo[FunctionsErrorDetailsKey] as? [String: Any]
            switch details?["reason"] as? String {
            case "PERSONAL_EMAIL_DOMAIN": return .personalEmailDomain
            case "NO_COMPANY_FOR_DOMAIN": return .noCompanyForDomain
            case "MEMBERSHIP_CONFLICT": return .membershipConflict
            case "RATE_LIMITED": return .rateLimited
            case "PROVIDER_NOT_ALLOWED", "EMAIL_NOT_VERIFIED": return .permissionDenied
            default: break
            }
            switch FunctionsErrorCode(rawValue: error.code) {
            case .unauthenticated: return .unauthenticated
            case .invalidArgument: return .invalidInput
            case .permissionDenied: return .permissionDenied
            case .notFound: return .noCompanyForDomain
            case .failedPrecondition: return .membershipConflict
            case .resourceExhausted: return .rateLimited
            case .unavailable, .deadlineExceeded: return .unavailable
            default: return .unknown
            }
        }
        if error.domain == FirestoreErrorDomain {
            switch FirestoreErrorCode.Code(rawValue: error.code) {
            case .permissionDenied: return .permissionDenied
            case .unauthenticated: return .unauthenticated
            case .unavailable, .deadlineExceeded: return .unavailable
            default: return .unknown
            }
        }
        return .unknown
    }
}

extension FirebaseAccountsRepository: MemberLocaleRepository {
    /// setMyLocaleV1: merges `{ locale }` into the caller's own profile. The server derives the uid and tenant from the
    /// auth; only the language is sent. Callers ignore failures (retried at the next launch).
    func setMyLocale(_ language: MemberLanguage) async throws {
        guard auth.currentUser != nil else { throw AccountsFailure.unauthenticated }
        do {
            let data = try JSONSerialization.jsonObject(with: JSONEncoder().encode(SetMyLocaleRequest(contractVersion: 1, locale: language.rawValue)))
            _ = try await functions.httpsCallable("setMyLocaleV1").call(data)
        } catch { throw Self.failure(error) }
    }
}

extension FirebaseAccountsRepository: InterestCatalogRepository {
    /// Reads the shared `tags` catalog (verified users only). Malformed documents are
    /// skipped rather than failing the whole catalog; InterestCatalog sorts the result.
    func interestTags() async throws -> [InterestTag] {
        guard let user = auth.currentUser, user.isEmailVerified else { throw AccountsFailure.unauthenticated }
        do {
            let snapshot = try await firestore.collection("tags").getDocuments()
            return snapshot.documents.compactMap { TagDocumentMapper.decode(id: $0.documentID, fields: $0.data()) }
        } catch { throw Self.failure(error) }
    }
}

/// Maps `tags/{tagId}` (contracts `Tag`: name, icon, sortOrder) without Codable.
enum TagDocumentMapper {
    static func decode(id: String, fields: [String: Any]) -> InterestTag? {
        guard !id.isEmpty, let name = fields["name"] as? String, let icon = fields["icon"] as? String,
              let order = fields["sortOrder"] as? NSNumber, CFGetTypeID(order) != CFBooleanGetTypeID(),
              let sortOrder = Int(exactly: order.doubleValue) else { return nil }
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        return InterestTag(id: id, name: trimmed, icon: icon, sortOrder: sortOrder)
    }
}

extension FirebaseAccountsRepository: TeamCatalogRepository {
    /// Reads `companies/{companyId}/teams` (same-company members only). Archived and malformed documents are
    /// skipped rather than failing the whole catalog; TeamCatalog sorts the result.
    func teams(companyID: String) async throws -> [TeamTag] {
        guard let user = auth.currentUser, user.isEmailVerified else { throw AccountsFailure.unauthenticated }
        guard MemberEventsRepository.validID(companyID) else { throw AccountsFailure.invalidInput }
        do {
            let snapshot = try await firestore.collection("companies").document(companyID).collection("teams").getDocuments()
            return snapshot.documents.compactMap { TeamDocumentMapper.decode(id: $0.documentID, fields: $0.data()) }
        } catch { throw Self.failure(error) }
    }
}

/// Maps `companies/{c}/teams/{teamId}` (contracts `Team`: name, archived) without Codable.
enum TeamDocumentMapper {
    static func decode(id: String, fields: [String: Any]) -> TeamTag? {
        guard MemberEventsRepository.validID(id), let name = fields["name"] as? String else { return nil }
        // Archived teams are hidden from members; a missing flag means active.
        if (fields["archived"] as? Bool) == true { return nil }
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        return TeamTag(id: id, name: trimmed)
    }
}

extension FirebaseAccountsRepository {
    /// The foreground window's top-most view controller, to present Google sign-in.
    static func topViewController() -> UIViewController? {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        let window = scenes.first(where: { $0.activationState == .foregroundActive })?.keyWindow ?? scenes.first?.keyWindow
        var top = window?.rootViewController
        while let presented = top?.presentedViewController { top = presented }
        return top
    }
}

@MainActor private final class ObservationLease {
    private let auth: Auth
    private let firestore: Firestore
    private var authHandle: AuthStateDidChangeListenerHandle?
    private var profileHandle: ListenerRegistration?
    private var continuation: AsyncStream<AccountObservation>.Continuation?
    private var generation = 0
    init(auth: Auth, firestore: Firestore) { self.auth = auth; self.firestore = firestore }
    func start(_ continuation: AsyncStream<AccountObservation>.Continuation) {
        self.continuation = continuation
        authHandle = auth.addStateDidChangeListener { [weak self] _, _ in
            // Read the latest SDK identity after the actor hop; queued callbacks may be stale.
            Task { @MainActor [weak self] in self?.refresh() }
        }
    }
    func refresh() { receive(auth.currentUser.map { AccountIdentity(uid: $0.uid, isEmailVerified: $0.isEmailVerified) }) }
    func clearProfile() { generation += 1; profileHandle?.remove(); profileHandle = nil }
    private func receive(_ identity: AccountIdentity?) {
        guard let continuation else { return }
        clearProfile()
        continuation.yield(.identity(identity))
        guard let identity, identity.isEmailVerified else { return }
        let generation = generation
        profileHandle = firestore.collection("users").document(identity.uid).addSnapshotListener { [weak self] snapshot, error in
            let event: AccountObservation
            if let error { event = .failure(uid: identity.uid, FirebaseAccountsRepository.failure(error)) }
            else if let snapshot {
                do { event = .profile(uid: identity.uid, try AccountDocumentMapper.decode(id: snapshot.documentID, fields: snapshot.exists ? snapshot.data() : nil)) }
                catch { event = .failure(uid: identity.uid, .invalidProfile) }
            } else { event = .failure(uid: identity.uid, .unavailable) }
            Task { @MainActor [weak self] in
                guard let self, self.generation == generation else { return }
                self.continuation?.yield(event)
            }
        }
    }
    func cancel() {
        clearProfile()
        if let authHandle { auth.removeStateDidChangeListener(authHandle) }; authHandle = nil
        continuation?.finish(); continuation = nil
    }
}

/// Firestore persistence is mapped explicitly; Codable JSON DTO dates are not used here.
enum AccountDocumentMapper {
    static func decode(id: String, fields: [String: Any]?) throws -> AppUser? {
        guard let f = fields else { return nil }
        func string(_ key: String) throws -> String { guard let value = f[key] as? String else { throw AccountsFailure.invalidProfile }; return value }
        func strings(_ key: String) throws -> [String] { guard let value = f[key] as? [String] else { throw AccountsFailure.invalidProfile }; return value }
        func integer(_ key: String) throws -> Int {
            guard let value = f[key] as? NSNumber, CFGetTypeID(value) != CFBooleanGetTypeID(), value.doubleValue.isFinite,
                  value.doubleValue.rounded() == value.doubleValue, let result = Int(exactly: value.doubleValue) else { throw AccountsFailure.invalidProfile }
            return result
        }
        guard let timestamp = f["createdAt"] as? Timestamp else { throw AccountsFailure.invalidProfile }
        let profile = try AppUser(id: id, companyId: string("companyId"), displayName: string("displayName"), email: string("email"), photoURL: string("photoURL"), avatarId: string("avatarId"), department: string("department"), jobTitle: string("jobTitle"), city: string("city"), role: string("role"), interestTagIds: strings("interestTagIds"), travelRadiusMiles: integer("travelRadiusMiles"), availability: strings("availability"), friendIds: strings("friendIds"), favoritePhotoIds: strings("favoritePhotoIds"), pointsBalance: integer("pointsBalance"), createdAt: timestamp.dateValue(), teamIds: (f["teamIds"] as? [Any])?.compactMap { $0 as? String }, locale: f["locale"] as? String)
        _ = try MembershipContext(uid: id, profile: profile)
        return profile
    }
}

private extension EditableProfile {
    func validatedFields() throws -> [String: Any] {
        try validate()
        // displayName is server-written from OAuth (ADR 0007) and not client-editable.
        return ["photoURL": photoURL, "avatarId": avatarId,
                "department": department, "jobTitle": jobTitle, "city": city,
                "interestTagIds": interestTagIds, "travelRadiusMiles": travelRadiusMiles,
                "availability": availability]
    }
}
