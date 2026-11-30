# Work session

User: sandervonk
Date: 2026-11-30
Workstream: 06-admin-portal
Agent: Claude (Opus)
Status: completed

## Summary

Owner request: "for admins, some way to get to a webview of the admin site within the app." Added a Profile > Admin portal row for admins and organizers that opens letsdip.work/admin in an in-app WKWebView, signed in through a Google ID token handoff to a new portal route.

## Changes

- iOS: `ui/DIP/Domain/Accounts/AdminPortal.swift` (role gate matching the portal's `isStaff`, site + navigation policy, sign-in protocol), `ui/DIP/Data/Accounts/GoogleAdminPortalSignIn.swift` (GoogleSignIn restore/refresh, refuses a Google account other than the Firebase user's), `ui/DIP/Features/Profile/AdminPortalModel.swift` and `AdminPortalScreen.swift` (full-screen web view, close, Open in Safari, loading, offline/sign-in/load failures with retry). Wired through `DIPProfileScreen`, `DIPPrototypeApp`, `DIPMemberHome`, `DIPApp`, `FirebaseBootstrap`. Strings in `ui/DIP/Resources/Localizable.xcstrings` (en + es).
- Web admin: `apps/admin/src/app/handoff/` (reads `#id_token`, strips the fragment, `signInWithCredential`, goes to Overview or shows a failure), `lib/handoff.ts`, `AdminApi.signInWithGoogleIdToken` (live adapter), `AppProvider.signInWithHandoff`, login i18n keys (en/es).
- Tests: `ui/DIPTests/Accounts/AdminPortalTests.swift`, `apps/admin/src/lib/__tests__/handoff.test.ts`, `apps/admin/src/components/__tests__/Handoff.test.tsx`.
- Docs: Profile README section.

## Validation

- `npx tsc --noEmit -p apps/admin`: clean. `npx eslint` on the changed admin files: clean.
- `npx vitest run src/lib/__tests__/handoff.test.ts src/components/__tests__/Handoff.test.tsx` (apps/admin): 7 passed. Existing UserSettings, LanguageSettings, Shell.scroll and liveConfig tests: 16 passed.
- `npm run check:admin-i18n`: OK. `python3 scripts/ios-i18n-check.py`: OK (after `ios-i18n-sync.py` and es translations).
- `xcodegen generate`; `xcodebuild build-for-testing` (iPhone 18 Pro simulator, iOS 27.2): succeeded. `xcodebuild test-without-building -only-testing:DIPTests/AdminPortalTests`: 9 passed.
- Simulator check with `--mock-organizer --screen=profile --admin-portal-url=http://127.0.0.1:3100/admin/` against a local mock-mode portal: row shows, web view opens with spinner, portal loads, offline state when the server is down. Full suites not run (targeted tests only).

## Decisions

- Sign-in uses the Google ID token, not a custom-token callable. Every callable (admin, organizer, challenges, accounts, ...) rejects `sign_in_provider != "google.com"`; a custom-token session would be `custom` and need those checks widened across ~10 modules, plus a new deployed function and the Token Creator IAM role. Signing the web SDK in with `GoogleAuthProvider.credential(idToken)` gives an ordinary `google.com` session, so no backend change and no function deploy. The token rides in the URL fragment (never sent to a server) and is stripped before use.
- A persistent web view store with sign-in inside the web view was rejected: the portal signs in with a Google popup, which Google blocks in embedded web views.
- The web view's data store is non-persistent, so no portal session survives closing the sheet or signing out of the app.
- Entry shown for admin and organizer, matching `apps/admin` `isStaff`.

## Handoff

Needs a Hosting deploy of the admin site after merge for the `/admin/handoff/` route; no Functions deploy. Live end-to-end handoff was not exercised (no real Google account in the simulator; the route is not deployed).
