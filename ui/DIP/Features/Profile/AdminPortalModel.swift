import DIPAccounts
import Foundation
import Observation

/// Profile > Admin portal: signs the web portal in with the app's Google session, then tracks the web view's first load.
///
/// Without a sign-in source (fixture and unconfigured builds) the portal opens on its own sign-in page.
@MainActor @Observable final class AdminPortalModel: Identifiable {
    enum Phase: Equatable {
        /// Getting the Google ID token for the handoff.
        case preparing
        /// The web view is loading `request`; the spinner stays until the first page has finished.
        case loading
        case ready
        case failed(Failure)
    }

    enum Failure: Equatable { case offline, signIn, page }

    let site: AdminPortalSite
    private let signIn: AdminPortalSignIn?
    private(set) var phase: Phase = .preparing
    /// What the web view should load; a new value (even the same URL) means load again.
    private(set) var request: Request?
    /// The page on screen, for "Open in Safari".
    private(set) var currentURL: URL?

    struct Request: Equatable {
        let id: UUID
        let url: URL
    }

    init(site: AdminPortalSite = .production, signIn: AdminPortalSignIn?) {
        self.site = site
        self.signIn = signIn
    }

    /// Starts (or retries) the handoff and the first load.
    func start() async {
        phase = .preparing
        let url: URL
        if let signIn {
            do { url = site.handoffURL(idToken: try await signIn.googleIDToken()) }
            catch AdminPortalSignInFailure.network { phase = .failed(.offline); return }
            catch { phase = .failed(.signIn); return }
        } else {
            url = site.root
        }
        request = Request(id: UUID(), url: url)
        phase = .loading
    }

    /// The web view committed or finished a page. The handoff token never becomes `currentURL` (the page strips it).
    func pageChanged(_ url: URL?) {
        guard let url, site.isPortal(url) else { return }
        var components = URLComponents(url: url, resolvingAgainstBaseURL: false)
        components?.fragment = nil
        currentURL = components?.url ?? url
    }

    func didFinishLoading() {
        if phase == .loading { phase = .ready }
    }

    /// A failed main-frame load. Once the portal is up, its own screens handle errors (a later failed link keeps it).
    func didFailLoading(_ error: Error) {
        let error = error as NSError
        // A navigation replaced by another one (or cancelled by the policy) is not a failure.
        if error.domain == NSURLErrorDomain && error.code == NSURLErrorCancelled { return }
        if error.domain == "WebKitErrorDomain" && error.code == 102 { return } // frame load interrupted by policy change
        guard phase == .loading else { return }
        phase = .failed(Self.isOffline(error) ? .offline : .page)
    }

    /// The web content process ended (memory pressure); the portal is reloaded through a fresh handoff.
    func webContentTerminated() {
        phase = .failed(.page)
    }

    nonisolated static func isOffline(_ error: NSError) -> Bool {
        guard error.domain == NSURLErrorDomain else { return false }
        return [NSURLErrorNotConnectedToInternet, NSURLErrorNetworkConnectionLost, NSURLErrorTimedOut,
                NSURLErrorCannotFindHost, NSURLErrorCannotConnectToHost, NSURLErrorDNSLookupFailed,
                NSURLErrorDataNotAllowed, NSURLErrorInternationalRoamingOff].contains(error.code)
    }
}

/// What the shell needs to offer Profile > Admin portal. Exists only for roles that can use the portal.
struct AdminPortalLauncher {
    let site: AdminPortalSite
    let makeSignIn: @MainActor () -> AdminPortalSignIn?

    /// Nil for members, so their Profile never shows the row.
    init?(role: MembershipRole, site: AdminPortalSite = Self.configuredSite(), makeSignIn: @escaping @MainActor () -> AdminPortalSignIn?) {
        guard AdminPortalAccess.isAvailable(for: role) else { return nil }
        self.site = site
        self.makeSignIn = makeSignIn
    }

    @MainActor func makeModel() -> AdminPortalModel { AdminPortalModel(site: site, signIn: makeSignIn()) }

    /// Production, or (Debug only) `--admin-portal-url=<root>` for a local portal build, e.g. `http://localhost:3000/admin/`.
    static func configuredSite(arguments: [String] = ProcessInfo.processInfo.arguments) -> AdminPortalSite {
        guard let value = MockLaunch.Flags.value(of: "--admin-portal-url=", arguments: arguments),
              let url = URL(string: value.hasSuffix("/") ? value : value + "/"),
              let scheme = url.scheme?.lowercased(), scheme == "https" || scheme == "http", url.host() != nil
        else { return .production }
        return AdminPortalSite(root: url)
    }
}
