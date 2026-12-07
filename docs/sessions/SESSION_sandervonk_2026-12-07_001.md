# Work session

User: sandervonk
Date: 2026-12-07
Workstream: event-cover-library
Status: completed

## Summary
An event listing should never show photos from an event that hasn't happened yet. Upcoming and ongoing events now always show their library cover (the one Dipbot picks in the admin portal), and only an event that has ended may use one of its own album photos as its cover. The climbing capture fixture uses the library cover Dipbot picks for its title and description instead of a photo from the climb.

## Changes
- MemberEventAppRepository: the album photo is only offered as the cover once the event has ended; otherwise the catalog cover URL (or the tag default) is used.
- DIPMockFixtures+Ad2: the climb's cover is `catalog://cover/climbing-outdoor-rock-2100050`.
- Removed the EventCardCragClimb image asset. The album photos CragPhoto1 to 3 are unchanged.
- Ad2FixtureTests: the climb uses the hosted library cover and never one of its own photos.

## Validation
- `swift test` in DIPCore: 366 XCTest tests and the Swift Testing suites pass.
- DIPTests MemberAlbumTests and MemberEventAppRepositoryTests: 16 tests pass.
- The app builds for the iPhone 18 Pro Max simulator.
- The hosted cover URL for climbing-outdoor-rock-2100050 returns HTTP 200.
- Ran the portal's cover pick (`pickCover`) locally against the bundled cover index for this title, description and tags, read-only: climbing-outdoor-rock-2100050 is the top match (score 18, ahead of climbing-gym-wall at 15) and a clear lexical winner, and the heuristic pick returns it too.

## Decisions
Ended events may still use an album photo as their cover, since by then the photos are of something that happened. The cover pick was checked with the local function code rather than the portal's cover callable, because the callable spends a credit and writes pick and audit records to production.

## Handoff
The ad2-climbing screens on the screens/ad2-climbing branch (not for merging) were recaptured with the library cover.
