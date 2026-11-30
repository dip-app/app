import DIPCore
import DIPDesignSystem
import SwiftUI
import UIKit
import WebKit

/// Profile > Admin portal: the web admin portal in an in-app web view, for admins and organizers.
///
/// The web view keeps its cookies and storage in memory only, so nothing outlives the sheet: each opening signs in
/// again through the handoff, and signing out of the app leaves no portal session behind on the device.
struct AdminPortalScreen: View {
    @State var model: AdminPortalModel
    let onClose: () -> Void
    @Environment(\.openURL) private var openURL

    var body: some View {
        VStack(spacing: 0) {
            InviteSheetHeader(
                title: String(localized: "adminPortal.title", defaultValue: "Admin portal", comment: "Admin portal sheet title (the web admin site shown inside the app)"),
                closeIdentifier: "adminPortal.close",
                accessory: AnyView(safariButton),
                onClose: onClose)
            ZStack {
                if let request = model.request {
                    AdminPortalWebView(request: request, model: model, openExternally: { openURL($0) })
                        .opacity(model.phase == .ready ? 1 : 0)
                        .accessibilityHidden(model.phase != .ready)
                        // The page scrolls under the home indicator; WebKit insets its content for the safe area.
                        .ignoresSafeArea(edges: .bottom)
                }
                overlay
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .background(DIPTokens.Color.surfaceDefault.swiftUIColor)
        .preferredColorScheme(.light)
        .task { await model.start() }
    }

    /// Opens the page on screen (or the portal root) in Safari, where Google sign-in works normally.
    private var safariButton: some View {
        Button { openURL(model.currentURL ?? model.site.root) } label: { InviteSheetHeader.circle(systemName: "safari") }
            .buttonStyle(DIPPressFeedbackStyle())
            .accessibilityLabel(String(localized: "adminPortal.openInSafari", defaultValue: "Open in Safari", comment: "Admin portal: button that opens the admin site in Safari"))
            .accessibilityIdentifier("adminPortal.safari")
    }

    @ViewBuilder private var overlay: some View {
        switch model.phase {
        case .preparing, .loading:
            ProgressView()
                .controlSize(.large)
                .tint(DIPTokens.Color.actionPrimary.swiftUIColor)
                .accessibilityLabel(String(localized: "adminPortal.loading", defaultValue: "Opening the admin portal", comment: "Admin portal: accessibility label of the loading spinner"))
                .accessibilityIdentifier("adminPortal.loading")
        case .ready:
            EmptyView()
        case .failed(let failure):
            DIPEmptyState(
                screen: "admin-portal", title: Self.title(failure), message: Self.message(failure), tone: .failure,
                actionTitle: String(localized: "adminPortal.retry", defaultValue: "Try again", comment: "Admin portal: retry button after the portal could not open"),
                action: { Task { await model.start() } })
                .padding(.horizontal, 20)
                .frame(maxHeight: .infinity, alignment: .top)
                .padding(.top, 12)
        }
    }

    static func title(_ failure: AdminPortalModel.Failure) -> String {
        switch failure {
        case .offline: String(localized: "adminPortal.offline.title", defaultValue: "You’re offline", comment: "Admin portal: title when there is no connection")
        case .signIn: String(localized: "adminPortal.signIn.title", defaultValue: "We couldn’t sign you in", comment: "Admin portal: title when the app could not sign the admin site in")
        case .page: String(localized: "adminPortal.page.title", defaultValue: "The admin portal didn’t load", comment: "Admin portal: title when the admin site failed to load")
        }
    }

    static func message(_ failure: AdminPortalModel.Failure) -> String {
        switch failure {
        case .offline: String(localized: "adminPortal.offline.message", defaultValue: "Check your connection and try again.", comment: "Admin portal: message when there is no connection")
        case .signIn: String(localized: "adminPortal.signIn.message", defaultValue: "Try again, or open the portal in Safari and sign in with Google there.", comment: "Admin portal: message when the app could not sign the admin site in")
        case .page: String(localized: "adminPortal.page.message", defaultValue: "Try again in a moment, or open it in Safari.", comment: "Admin portal: message when the admin site failed to load")
        }
    }
}

/// The WKWebView, kept to the portal's host (`AdminPortalSite.decide`); other links open outside the app.
private struct AdminPortalWebView: UIViewRepresentable {
    let request: AdminPortalModel.Request
    let model: AdminPortalModel
    let openExternally: (URL) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(model: model, openExternally: openExternally) }

    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        let view = WKWebView(frame: .zero, configuration: configuration)
        view.navigationDelegate = context.coordinator
        view.uiDelegate = context.coordinator
        view.allowsBackForwardNavigationGestures = true
        view.isOpaque = false
        view.backgroundColor = .clear
        view.accessibilityIdentifier = "adminPortal.web"
        // The portal routes client-side (history.pushState), which no navigation callback reports.
        context.coordinator.urlObservation = view.observe(\.url, options: [.new]) { [weak coordinator = context.coordinator] view, _ in
            let url = view.url
            Task { @MainActor in coordinator?.model.pageChanged(url) }
        }
        return view
    }

    func updateUIView(_ view: WKWebView, context: Context) {
        context.coordinator.openExternally = openExternally
        guard context.coordinator.loadedRequest != request.id else { return }
        context.coordinator.loadedRequest = request.id
        view.load(URLRequest(url: request.url))
    }

    @MainActor final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
        let model: AdminPortalModel
        var openExternally: (URL) -> Void
        var loadedRequest: UUID?
        var urlObservation: NSKeyValueObservation?

        init(model: AdminPortalModel, openExternally: @escaping (URL) -> Void) {
            self.model = model
            self.openExternally = openExternally
        }

        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
            guard let url = action.request.url else { return .cancel }
            // A nil target frame is a new window (target=_blank): it opens in place when it is the portal.
            switch model.site.decide(url, isMainFrame: action.targetFrame?.isMainFrame ?? true) {
            case .allow: return .allow
            case .openExternally: openExternally(url); return .cancel
            case .cancel: return .cancel
            }
        }

        /// `window.open` / target=_blank: portal pages load in this view, anything else leaves the app.
        func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                     for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
            guard let url = action.request.url else { return nil }
            switch model.site.decide(url, isMainFrame: true) {
            case .allow: webView.load(URLRequest(url: url))
            case .openExternally: openExternally(url)
            case .cancel: break
            }
            return nil
        }

        func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) { model.pageChanged(webView.url) }
        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            model.pageChanged(webView.url)
            model.didFinishLoading()
        }
        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { model.didFailLoading(error) }
        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            model.didFailLoading(error)
        }
        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { model.webContentTerminated() }
    }
}
