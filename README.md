# DIP

DIP helps coworkers find and join activities together, like puppy yoga, kayaking or a games night, so meeting people at work takes less effort and feels less awkward, especially for newcomers. Employees sign in with their work Google account, land in their company's space, join events, chat and share photos with the people going, and take part in a weekly challenge. Organizers and admins run it all from a web portal.

DIP is a native SwiftUI app (iOS 17+, Swift 6) backed by Firebase, built for CMU 67-443 by Team 05. It is in TestFlight today, and the backend is live in the Firebase project `team05-dip`.

<p align="center"><img src="docs/screenshots/poster.jpg" width="900" alt="DIP poster: Find your people at work, with the Home, event and photo album screens"></p>

| Home | Event | Activity chat |
| --- | --- | --- |
| <img src="docs/screenshots/home.png" width="200" alt="Home with this week's Fitness challenge and joined events shown as blurred cards with a Joined tag"> | <img src="docs/screenshots/event.png" width="200" alt="Puppy Yoga event page with time, place, cost, points and who is attending"> | <img src="docs/screenshots/chat.png" width="200" alt="Activity chat for an event"> |

| Album | Invitations | Rewards |
| --- | --- | --- |
| <img src="docs/screenshots/album.png" width="200" alt="Shared photo album for a past event, with hearts"> | <img src="docs/screenshots/invitations.png" width="200" alt="Invitations from coworkers with Accept and Decline"> | <img src="docs/screenshots/rewards.png" width="200" alt="Rewards tab with a redeemed challenge reward and the raffle"> |

<p align="center"><img src="docs/screenshots/portal.png" width="760" alt="Admin portal Events list with dates, places, prices, points and attendance"></p>

## For graders: run it in 5 minutes

You don't need our Firebase project, a Google account or a paid Apple team. A Debug build with no Firebase config runs the real app on built-in demo data.

1. Install Xcode (iOS 17 SDK or later) and XcodeGen: `brew install xcodegen`.
2. Generate the project: `cd ui && xcodegen generate`. The `.xcodeproj` is generated, so it is not in the repo.
3. Signing. `ui/Config/Base.xcconfig` signs with our paid team. To use your own (a free Personal Team works), copy the example file and set your team:

   ```sh
   cp ui/Config/Local.example.xcconfig ui/Config/Local.xcconfig
   # then edit ui/Config/Local.xcconfig: uncomment the "Graders" lines and put your Team ID in DEVELOPMENT_TEAM
   cd ui && xcodegen generate
   ```

   Run `xcodegen generate` again after any signing change, because it overwrites changes made in Xcode's Signing tab.
4. Open `ui/DIP.xcodeproj`, choose the **DIP** scheme and an iPhone simulator, and press Run. Keep the **Debug** configuration (the default).
5. Tap **Continue with Google**. With no Firebase config you are signed in straight away as a demo member of a demo company. No Google sheet appears.
6. A short tour of the app follows. Tap **Skip** at the top right to go straight to Home.

Useful launch arguments (Edit Scheme, then Run, then Arguments; Debug only):

| Argument | What it does |
| --- | --- |
| `--mock-member` | Skips sign-in and opens Home as the demo member Sam Rivera |
| `--mock-onboarding` | Starts signed out, so you see welcome, sign-in and the tour |
| `--mock-organizer` | Opens as an organizer |
| `--reset-onboarding` | Replays the tour |
| `--no-resolving-delay` | Drops the 2-second "Finding your company" animation |
| `-AppleLanguages (es)` | Runs the app in Spanish |

What the demo run can't show, and why:

- **Live company data.** Real sign-in needs our `GoogleService-Info.plist`, a work Google account on a company domain (personal Gmail is refused by design) and an App Check debug token. We can give TAs a demo account on request.
- **Push notifications, Universal Links and email** need the paid Apple team, an APNs key and email DNS. They work in our TestFlight build.
- **Organizer tools** (create and edit events, check-in, challenge review, member import) are in the web admin portal, by design: organizers work at a desk. Run it on demo data with `cd apps/admin && npm ci && npm run dev`, then open http://localhost:3100. The live portal is at https://letsdip.work/admin/.
- **Rewards.** Finishing the weekly challenge unlocks a reward. Opening its code redeems it once per member and saves the redemption to your account, and the card then reads Redeemed. Codes are placeholders, redeeming does not spend points, and raffle entry is not wired to a backend yet.
- A Release or Archive build without Firebase config shows "Sign-in isn't available". That is expected: use Debug.

## What's built

Scope came from our Sprint 3 V1/V2 schedule, agreed with our TA on October 25, 2026.

**Must-haves (V1, due Nov 9)**

| ID | Feature | Where |
| --- | --- | --- |
| V1-01 | Google sign-in; your company comes from your email domain | `ui/DIP/Features/Accounts`, `resolveMembershipV1` |
| V1-02 | Profile with interests, picked from ten broad interests that match the weekly themes | `ui/DIP/Features/Profile` |
| V1-03, V1-04 | Browse this week's events, event details, see who's going | `Features/Home`, `Features/EventDetails`, `Features/Participants` |
| V1-05 | Organizers create and edit events | Admin portal (`apps/admin`), `createEventV1`, `updateEventV1` |
| V1-06, V1-07 | Join or leave an event; My Events | `Features/EventDetails`, `Features/MyEvents`, `setRsvpV1` |
| V1-08, V1-09 | Default event images; share an event link | `ShareLink` in `DIPEventDetailsScreen.swift`, share pages at `letsdip.work/e/…` |

**Want-to-haves (V2, due Dec 4)**

| ID | Feature | Where |
| --- | --- | --- |
| V2-01 | Invite a coworker to an event | `Features/Invites` |
| V2-02 | Weekly challenges with photo submissions | `Features/Challenge` |
| V2-03 | Attendance check-in and challenge approval | Admin portal |
| V2-04 | Points and rewards | Server-owned ledger; Rewards tab with per-member challenge reward redemption (`redeemRewardV1`) |
| V2-05 | Shared photo albums for past events, with comments and hearts | `Features/Album`, `Features/PhotoComments` |
| V2-06 | Filter events by your interests | `DIPHomeScreen.swift`, `DIPCore/DIPInterestFilter.swift` |

**Stretch goals we shipped:** activity chat with photos, typing indicators and double-tap hearts (`Features/Chat`); in-app notifications (`Features/Notifications`); push notifications; calendar conflict warnings (EventKit); Dipbot AI event ideas in the portal; a two-screen layout for foldable-size displays (`Features/Duo`); Spanish localization; shake to report a bug. On Home, events you have joined show as blurred cards with a Joined tag, so open spots stand out. **Still future work:** raffle entry, real partner reward codes, venue weather, Apple sign-in.

## How it's built

```text
ui/                        iOS app (XcodeGen project.yml)
  DIP/App                  app entry, launch modes, app delegate
  DIP/Domain               repository protocols and domain types
  DIP/Data                 Firebase adapters (the only code that imports Firebase)
  DIP/Features/<feature>   SwiftUI views and @Observable view models, one folder per feature
  Packages/DIPCore         domain logic, view models (DIPPresentation) and mock data (DIPMockData)
  Packages/DIPAccounts     sign-in session and membership
  Packages/DIPDesignSystem design tokens and shared components
  Packages/DIPContracts    DTOs generated from contracts/
gcp/                       Cloud Functions (TypeScript), Firestore and Storage rules, indexes
apps/admin                 Next.js admin portal (static export on Firebase Hosting)
contracts/                 JSON schemas shared by app, backend and portal
```

Design decisions worth knowing:

- **Views, view models, repository protocols, adapters.** Every data source is a protocol (`DIPRepository`, `EventReadSource`, `ChatSource`, `PhotoAlbumSource`, `PushSystem` and others) with a Firebase implementation in `Data/` and a mock in `DIPMockData`. That is how the demo run works with no backend, and how view models are unit tested.
- **The server owns anything that could be cheated.** Points, counts, roles and membership are written only by Cloud Functions. Clients read through Firestore rules that scope every read to your company, with emulator tests for tenant isolation.
- **One contract, three clients.** `contracts/v1/models.schema.json` generates the Swift DTOs and the TypeScript types, so the app, backend and portal can't drift.
- **Design tokens.** `ui/DesignSystem/tokens.json` generates the Swift tokens. The app is light-only by design; the brand palette was drawn for light backgrounds.
- **Accessibility.** VoiceOver labels and announcements, Dynamic Type, and Reduce Motion support. See `docs/milestones/v2/ACCESSIBILITY.md`.
- Swift 6 strict concurrency, String Catalogs for localization, and Firebase App Check on every callable.

Diagrams of the module graph, the view to adapter layers, the runtime data flow and the design system from tokens up to screens are in [docs/structure.md](docs/structure.md).

More detail: [architecture](docs/architecture.md), [decision records](docs/adr/README.md), [contracts](contracts/README.md), [design system](docs/design/README.md).

## Tests

None of these need our Firebase project.

| Command | What it runs |
| --- | --- |
| `npm ci` then `npm run test:swift` | Unit tests for the 4 Swift packages (DIPCore view models and domain logic, accounts, design system, contracts) |
| `cd ui && xcodebuild test -project DIP.xcodeproj -scheme DIP -destination 'platform=iOS Simulator,name=iPhone 18 Pro' -only-testing:DIPTests CODE_SIGNING_ALLOWED=NO` | App unit tests: data mappers, RSVP, chat, album, push, calendar, onboarding. Pick any simulator from `xcodebuild -showdestinations` |
| `npm run check` | Backend unit tests, generated-code checks, localization checks |
| `npm run test:rules` | Firestore and Storage rules against the emulator (needs JDK 21) |
| `npm --prefix apps/admin test` | Admin portal tests |
| `npm run coverage:ios`, `npm run coverage:functions` | Coverage reports |

Roughly 800 Swift unit tests, 1,700 backend tests, 150 rules tests and 800 portal tests. UI tests live in `ui/DIPUITests` and are optional. A few live-backend tests skip themselves unless the emulators are seeded. V1 coverage is recorded in [VERIFICATION.md](docs/milestones/v1/VERIFICATION.md).

## Full local setup (backend and contributors)

Use Node 24.12+ (`nvm install && nvm use`), npm, Python 3, JDK 21+ for the Firebase emulators, and XcodeGen. `npm run generate` regenerates contracts and tokens after a source change; `npm run check:generated` verifies them. `npm run emulators` starts local Firebase; `npm run seed` loads sample data. To connect the app to a real Firebase project, follow [ui/README.md](ui/README.md). Deploys are done by hand with the [deploy runbook](docs/ops/deploy-runbook.md); nothing in CI deploys the backend.

## Team and process

Team 05: Sander Vonk, Arianne Fels, Derek Li and Omer Gursoy. We tracked work in [V1 status](docs/milestones/v1/STATUS.md), [V2 feature status](docs/milestones/v2/FEATURE_STATUS.md) and GitHub issues, and kept a handoff log for every work session in `docs/sessions/`. Contributor notes are in [CONTRIBUTING.md](CONTRIBUTING.md) and [AGENTS.md](AGENTS.md), and the latest deploys and open work are in [CURRENT_STATE.md](CURRENT_STATE.md).
