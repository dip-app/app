# Work session

User: sandervonk
Date: 2026-12-11
Workstream: team-only-join-state
Status: handoff

## Summary
In the iOS app, someone outside a team-only event's teams can open its page, sees "Team only event" in the bottom bar in place of Join, and gets no Invite pill.

## Changes
- `DIPTeamAccess.isOutside` and `DIPEventDetail.isOutsideTeam` (DIPCore); `MemberEventAppRepository` computes it from the member's teams, joined state and role. Organizers, admins and members already going are never outside.
- `EventBarAction`: disabled bar on the event and participants pages. New string `event.bar.teamOnly`, with Spanish.
- Event page: the Invite pill is hidden for outsiders; Directions takes the slot.
- Debug only: `--mock-member-teams=<ids>` puts the mock member on other teams; team-only events for other teams leave Home and their pages show the outsider state.

## Validation
- `swift test` in DIPCore: 382 XCTest tests pass, including `TeamAccessTests`.
- `xcodebuild test -only-testing:DIPTests` on an iPhone 17 Pro simulator (iOS 27.2): 375 run, 0 failures, 2 skipped.
- `ios-i18n-sync.py` changed nothing and `ios-i18n-check.py` is OK (1222 keys).
- Outsider event page reviewed in mock mode on an iPhone 18 Pro simulator in English and Spanish. The participants page was not reviewed on screen, and the UI tests were not run.

## Decisions
The bar is display only; `setRsvpV1` is what must refuse outsiders.

## Handoff
To see the outsider page, launch with `--mock-member --mock-member-teams=team-platform` and open `dip://events/hike`; screenshots are on the `screens/teams` branch. Live outsiders can open the page only once the rules allow the read, and Join is only enforced once the server checks teams; both are on `claude/team-join-gate`.
