# Work session

User: sandervonk
Date: 2026-12-11
Workstream: teams-ios
Status: handoff

## Summary
Team-only events in the iOS app. Home cards show a mint "Team" chip in place of the going count, and the event page names the team or teams on the cover.

## Changes
- Contracts: optional `teamIds`, server-owned `audience` and team names on events, with the TypeScript and Swift models regenerated.
- Data: the member feed asks for events for everyone plus the member's own teams, and refetches when those teams change. Team names load once per session.
- Design system: `teamAccent` and `textOnTeam` tokens, `DIPTeamChip` and `DIPTeamText`, with Spanish strings.
- Home order: joined and very soon events first, then team-only events, then the rest. Calendar fit still holds inside each group.
- Mock data: the mock member is on Design; Cooking Class is Design only and Hike is Design + Growth.

## Validation
- `swift test`: DIPCore 378 XCTest and 88 Swift Testing tests pass, DIPAccounts 37 pass, DIPDesignSystem 49 pass.
- `xcodebuild test -only-testing:DIPTests` on an iPhone 17 Pro simulator (iOS 27.2): 373 run, 0 failures, 2 skipped.
- `generate-tokens.py --check` and `generate-contracts.py --check` pass. `ios-i18n-sync.py` changed nothing and `ios-i18n-check.py` is OK (1222 keys).
- Home and the event page reviewed in mock mode in English, Spanish (Home only) and accessibility large text: no clipped, wrapped or overlapping chips.
- Not run here: `npm run check`, `npm run test:rules` and the existing UI tests.

## Decisions
Joined and very soon (within 24 hours) events stay ahead of team-only events. At accessibility text sizes the chip drops its icon so the label keeps one line.

## Handoff
Combine with the backend and admin work for one pull request. The feed depends on the backend writing `audience` on every event, including existing ones, so deploy that and backfill before shipping this build. The new feed query (`companyId`, `status`, `audience`, `startTime`) also needs a composite index; `gcp/firestore.indexes.json` has none on this branch. Screenshots are on the `screens/teams` branch.
