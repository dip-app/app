import Foundation
@preconcurrency import FirebaseAuth
@preconcurrency import FirebaseCore
@preconcurrency import GoogleSignIn

/// The Google ID token behind the app's Firebase sign-in, for the admin portal handoff (`AdminPortalSignIn`).
///
/// GoogleSignIn keeps its session in the keychain; after a relaunch it is restored here. The token is refreshed when it
/// is close to expiring (Google ID tokens last about an hour) and is only returned when the Google account is the one
/// linked to the current Firebase user, so a stale Google session can never sign the portal in as someone else.
@MainActor final class GoogleAdminPortalSignIn: AdminPortalSignIn {
    private let auth: Auth
    init(auth: Auth) { self.auth = auth }

    func googleIDToken() async throws -> String {
        guard let firebaseUser = auth.currentUser,
              let googleUID = firebaseUser.providerData.first(where: { $0.providerID == GoogleAuthProviderID })?.uid,
              let clientID = FirebaseApp.app()?.options.clientID, !clientID.isEmpty
        else { throw AdminPortalSignInFailure.unavailable }
        let google = GIDSignIn.sharedInstance
        if google.configuration == nil { google.configuration = GIDConfiguration(clientID: clientID) }
        do {
            let user: GIDGoogleUser
            if let current = google.currentUser { user = current }
            else if google.hasPreviousSignIn() { user = try await google.restorePreviousSignIn() }
            else { throw AdminPortalSignInFailure.unavailable }
            guard user.userID == googleUID else { throw AdminPortalSignInFailure.unavailable }
            let fresh = try await user.refreshTokensIfNeeded()
            guard let token = fresh.idToken?.tokenString, !token.isEmpty else { throw AdminPortalSignInFailure.unavailable }
            return token
        } catch let failure as AdminPortalSignInFailure {
            throw failure
        } catch {
            let error = error as NSError
            throw error.domain == NSURLErrorDomain ? AdminPortalSignInFailure.network : AdminPortalSignInFailure.unavailable
        }
    }
}
