# Work session

User: sandervonk
Date: 2026-12-02
Workstream: 03-events-participation
Agent: Claude (Claude Code)
Status: completed

## Summary

My Events cards now get attendee avatars on first load, and the My Events tab uses a ticket icon instead of the 2x2 grid.

## Changes

- `ui/DIP/Data/Events/MemberEventAppRepository.swift`: joined events outside the feed (Memories, later Active Events) now go through the same bounded avatar preview prefetch as Home cards (4 reads in flight, limit 3 each) once their details load, and again on each refresh. Joined event details load 4 at a time instead of one after another. An in-flight set stops overlapping passes from reading the same event twice. Before, these events only got avatars after the event page's full attendee read.
- `ui/DIPTests/Events/MemberParticipationTests.swift`: `testMemoriesCardsGetAvatarPreviewsWithoutOpeningTheEvent` (two joined past events outside the feed get avatars without opening either; one preview read per event; none for an event with nobody going).
- `ui/Packages/DIPDesignSystem/Sources/DIPDesignSystem/Components/DIPHomeComponents.swift`, `ui/DIP/Features/Duo/DIPDuoShell.swift`: events tab uses the existing Heroicons ticket pair (`HeroiconsOutlineTicket` unselected, `navigation_HeroiconsSolidTicket` selected) in the floating bar and the Duo rail.
- `ui/DIP/Features/Onboarding/Scenes/MemoriesScene.swift`, `docs/milestones/v2/ONBOARDING_SPEC.md`: the accessibility-size "My Events" demo row uses SF Symbol `ticket` to match.

## Validation

- `npm run ios:generate` (xcodegen).
- `xcodebuild test -scheme DIP -only-testing:DIPTests/MemberParticipationTests` on the iPhone 18 Pro simulator: 11 passed.
- `xcodebuild test-without-building -only-testing:DIPTests/MemberEventAppRepositoryTests -only-testing:DIPTests/MemberAlbumTests`: 16 passed.
- Simulator screenshots of fixture mode (`--mock-member --screen=memories` and `--screen=home`) for the tab bar and Memories layout.

## Decisions

- Kept the Heroicons ticket pair rather than an SF Symbol: every other tab icon is a Heroicons outline/solid asset, so an SF Symbol would not match their stroke weight. Ticket avoids clashing with the calendar icon already used for Add to Calendar.
- No new repository protocol method: the existing `previewAttendees` read and the `previews` cache are reused.

## Handoff

- The live avatar path was verified by unit test only; a signed-in device run against Firebase was not done (fixture screenshots always had avatars).
- Active Events cards in My Events do not draw an avatar stack in the current design; their data is now prefetched too, but no UI was added.
- Duo rail icon change is code-only; not screenshotted on the iPhone Duo simulator.
