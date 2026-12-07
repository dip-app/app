# Work session

User: sandervonk
Date: 2026-12-06
Workstream: ad2-climbing-fixture
Status: completed

## Summary
A Debug-only capture fixture for the second commercial: `--ad2-climbing` puts "Saturday climb at the crag" (outdoor rock climbing, Outdoors + Fitness) at the top of Home, with Alex, Priya and Kai going and the mock member Sam joining. With `--screen=chat` it opens the climb's activity chat after the climb: three photos, Jordan's "same time next week?" and a heart on a photo, and it works with `--chat-upload-fixture=progress|done`. Release builds are unaffected.

## Changes
- DIPMockData `DIPMockFixtures+Ad2.swift`: `ad2CragClimb(joined:chat:)`, this coming Saturday at 9:00 AM at McConnells Mill State Park. Other upcoming fixtures move after it so discovery sorts it first.
- DIPMockRepository: joining the climb adds the member's face to its faces row.
- MockLaunch / DIPPrototypeApp: the flag selects the fixture, and the `--screen=` routes (event, attendees, invite picker, chat) open the climb instead of Puppy Yoga.
- PreviewAccountsRepository: with the flag, the mock member follows Outdoors, Fitness and Social, so Home shows the interest chips.
- Chat upload fixture thumbnails use the climbing photos with the flag.
- DIPApp: with the flag in a mock launch, asks for notification permission so `xcrun simctl push` can show the invitation banner (no APNs or Firebase registration).
- Home.xcassets: EventCardCragClimb and CragPhoto1 to 3 (Pexels License photos).
- Ad2FixtureTests.

## Validation
- `swift test` in DIPCore: 365 tests pass, including Ad2FixtureTests (the climb is the first discovery card and the first Outdoors card from every weekday, joining adds the member's face, the chat content).
- Captured the commercial's screens on the iPhone 18 Pro Max simulator: Home, Outdoors filter, the event before and after joining, Invite Others, the invite toast, the push banner and lock screen, and the chat with the upload in progress and done.

## Decisions
The fixture only applies with the launch flag in Debug mock launches, so every other review route and UI test keeps Puppy Yoga.

## Handoff
Screens are on the screens/ad2-climbing branch (not for merging).
