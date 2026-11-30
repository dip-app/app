import DIPAccounts
import Foundation
import XCTest
@testable import DIP

@MainActor private final class StubPortalSignIn: AdminPortalSignIn {
    var result: Result<String, Error>
    var calls = 0
    init(_ result: Result<String, Error>) { self.result = result }
    func googleIDToken() async throws -> String { calls += 1; return try result.get() }
}

@MainActor
final class AdminPortalTests: XCTestCase {
    private let site = AdminPortalSite.production

    // MARK: Who sees the entry (matches apps/admin isStaff)

    func testOnlyAdminsAndOrganizersGetTheEntry() {
        XCTAssertTrue(AdminPortalAccess.isAvailable(for: .admin))
        XCTAssertTrue(AdminPortalAccess.isAvailable(for: .organizer))
        XCTAssertFalse(AdminPortalAccess.isAvailable(for: .member))
        XCTAssertNotNil(AdminPortalLauncher(role: .admin, site: site, makeSignIn: { nil }))
        XCTAssertNotNil(AdminPortalLauncher(role: .organizer, site: site, makeSignIn: { nil }))
        XCTAssertNil(AdminPortalLauncher(role: .member, site: site, makeSignIn: { nil }))
    }

    // MARK: Site and navigation policy

    func testHandoffURLCarriesTheTokenInTheFragmentOnly() {
        let url = site.handoffURL(idToken: "aaa.bbb.ccc")
        XCTAssertEqual(url.absoluteString, "https://letsdip.work/admin/handoff/#id_token=aaa.bbb.ccc")
        XCTAssertNil(url.query())
    }

    func testMainFrameStaysOnThePortalHost() {
        func decide(_ string: String, main: Bool = true) -> AdminPortalSite.NavigationDecision {
            site.decide(URL(string: string)!, isMainFrame: main)
        }
        XCTAssertEqual(decide("https://letsdip.work/admin/overview/"), .allow)
        XCTAssertEqual(decide("https://LETSDIP.work/admin/events/?id=1"), .allow)
        XCTAssertEqual(decide("https://example.com/"), .openExternally)
        XCTAssertEqual(decide("https://letsdip.work.evil.example/admin/"), .openExternally)
        XCTAssertEqual(decide("http://letsdip.work/admin/"), .openExternally, "plain http is not the portal")
        XCTAssertEqual(decide("https://letsdip.work:8443/admin/"), .openExternally)
        XCTAssertEqual(decide("mailto:someone@example.com"), .openExternally)
        XCTAssertEqual(decide("tel:+15555550100"), .openExternally)
        XCTAssertEqual(decide("dip://events/abc"), .cancel)
        XCTAssertEqual(decide("file:///etc/hosts"), .cancel)
        XCTAssertEqual(decide("about:blank"), .cancel)
        // Subframes (reCAPTCHA for App Check) may load; odd schemes may not.
        XCTAssertEqual(decide("https://www.google.com/recaptcha/api2/anchor", main: false), .allow)
        XCTAssertEqual(decide("about:blank", main: false), .allow)
        XCTAssertEqual(decide("dip://x", main: false), .cancel)
    }

    func testDebugOverrideAcceptsOnlyWebURLs() {
        XCTAssertEqual(AdminPortalLauncher.configuredSite(arguments: []), .production)
        #if DEBUG
        XCTAssertEqual(AdminPortalLauncher.configuredSite(arguments: ["--admin-portal-url=http://localhost:3000/admin"]).root.absoluteString,
                       "http://localhost:3000/admin/")
        XCTAssertEqual(AdminPortalLauncher.configuredSite(arguments: ["--admin-portal-url=javascript:alert(1)"]), .production)
        XCTAssertEqual(AdminPortalLauncher.configuredSite(arguments: ["--admin-portal-url=not a url"]), .production)
        #endif
    }

    // MARK: Model

    func testStartSignsInThroughTheHandoff() async {
        let signIn = StubPortalSignIn(.success("aaa.bbb.ccc"))
        let model = AdminPortalModel(site: site, signIn: signIn)
        await model.start()
        XCTAssertEqual(signIn.calls, 1)
        XCTAssertEqual(model.phase, .loading)
        XCTAssertEqual(model.request?.url, site.handoffURL(idToken: "aaa.bbb.ccc"))
        model.pageChanged(URL(string: "https://letsdip.work/admin/overview/#frag"))
        model.didFinishLoading()
        XCTAssertEqual(model.phase, .ready)
        XCTAssertEqual(model.currentURL?.absoluteString, "https://letsdip.work/admin/overview/")
    }

    func testWithoutASignInSourceThePortalOpensOnItsOwnSignIn() async {
        let model = AdminPortalModel(site: site, signIn: nil)
        await model.start()
        XCTAssertEqual(model.request?.url, site.root)
        XCTAssertEqual(model.phase, .loading)
    }

    func testSignInFailuresShowRetryableStates() async {
        let signIn = StubPortalSignIn(.failure(AdminPortalSignInFailure.unavailable))
        let model = AdminPortalModel(site: site, signIn: signIn)
        await model.start()
        XCTAssertEqual(model.phase, .failed(.signIn))
        XCTAssertNil(model.request, "nothing loads without a sign-in")
        signIn.result = .failure(AdminPortalSignInFailure.network)
        await model.start()
        XCTAssertEqual(model.phase, .failed(.offline))
        signIn.result = .success("aaa.bbb.ccc")
        await model.start()
        XCTAssertEqual(model.phase, .loading)
        XCTAssertEqual(signIn.calls, 3)
    }

    func testLoadFailures() async {
        let model = AdminPortalModel(site: site, signIn: StubPortalSignIn(.success("aaa.bbb.ccc")))
        await model.start()
        model.didFailLoading(NSError(domain: NSURLErrorDomain, code: NSURLErrorCancelled))
        XCTAssertEqual(model.phase, .loading, "a cancelled navigation is not a failure")
        model.didFailLoading(NSError(domain: NSURLErrorDomain, code: NSURLErrorNotConnectedToInternet))
        XCTAssertEqual(model.phase, .failed(.offline))

        await model.start()
        let firstRequest = model.request
        model.didFailLoading(NSError(domain: NSURLErrorDomain, code: NSURLErrorBadServerResponse))
        XCTAssertEqual(model.phase, .failed(.page))
        await model.start()
        XCTAssertNotEqual(model.request, firstRequest, "a retry loads again with a fresh handoff")

        model.didFinishLoading()
        model.didFailLoading(NSError(domain: NSURLErrorDomain, code: NSURLErrorNotConnectedToInternet))
        XCTAssertEqual(model.phase, .ready, "once up, the portal handles its own errors")
        model.webContentTerminated()
        XCTAssertEqual(model.phase, .failed(.page))
    }

    func testPagesOffThePortalAreNotRememberedForSafari() async {
        let model = AdminPortalModel(site: site, signIn: nil)
        model.pageChanged(URL(string: "https://accounts.google.com/"))
        XCTAssertNil(model.currentURL)
    }
}
