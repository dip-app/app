import DIPAccounts
import Foundation

/// The web admin portal (letsdip.work/admin) opened inside the app from Profile.
///
/// Who sees the entry matches the portal's own gate (apps/admin `isStaff`: admin or organizer). It is a display
/// rule only: the portal reads the server-owned role again after sign-in, and every portal command re-checks it.
enum AdminPortalAccess {
    static func isAvailable(for role: MembershipRole) -> Bool {
        switch role {
        case .admin, .organizer: true
        case .member: false
        }
    }
}

/// Where the portal lives and which pages the in-app web view may show.
struct AdminPortalSite: Equatable, Sendable {
    /// The portal root, e.g. `https://letsdip.work/admin/`.
    let root: URL

    static let production = AdminPortalSite(root: URL(string: "https://letsdip.work/admin/")!)

    /// `handoff/#id_token=...` (apps/admin/src/app/handoff): the fragment never reaches the server, and the page
    /// removes it from the address before signing in.
    func handoffURL(idToken: String) -> URL {
        var components = URLComponents(url: root.appendingPathComponent("handoff/"), resolvingAgainstBaseURL: false)!
        components.fragment = "id_token=\(idToken)"
        return components.url!
    }

    enum NavigationDecision: Equatable { case allow, openExternally, cancel }

    /// The main frame stays on the portal's host (same scheme and port). Other web links and mail/phone links leave the
    /// app; anything else (custom schemes, file URLs) is dropped. Subframes (reCAPTCHA for App Check) are allowed.
    func decide(_ url: URL, isMainFrame: Bool) -> NavigationDecision {
        let scheme = url.scheme?.lowercased()
        if scheme == "about" || scheme == "blob" || scheme == "data" { return isMainFrame ? .cancel : .allow }
        if !isMainFrame { return scheme == "https" || scheme == "http" ? .allow : .cancel }
        if isPortal(url) { return .allow }
        switch scheme {
        case "https", "http", "mailto", "tel": return .openExternally
        default: return .cancel
        }
    }

    func isPortal(_ url: URL) -> Bool {
        url.scheme?.lowercased() == root.scheme?.lowercased()
            && url.host()?.lowercased() == root.host()?.lowercased()
            && url.port == root.port
    }
}

/// A Google ID token for the account signed in to the app, handed to the portal so the member is not asked to sign in
/// again (Google blocks its sign-in page inside embedded web views). Implementations MUST only return a token for the
/// Google account behind the current Firebase user.
@MainActor protocol AdminPortalSignIn: AnyObject {
    func googleIDToken() async throws -> String
}

enum AdminPortalSignInFailure: Error, Equatable {
    /// No Google session on this device for the signed-in account (e.g. restored from a backup).
    case unavailable
    /// The device is offline or Google did not answer.
    case network
}
