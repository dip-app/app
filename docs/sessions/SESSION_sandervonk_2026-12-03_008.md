# Work session

User: sandervonk
Date: 2026-12-03
Workstream: my-events-icon
Agent: Claude
Status: completed

## Summary

The My Events tab now uses a calendar with a check mark in place of the ticket from #396. The outline version shows when the tab is unselected and the solid version when it is selected. The change covers the floating tab bar, the Duo rail and the onboarding row shown at accessibility sizes. Testers had not understood the earlier grid icon or the ticket, so the new icon was picked by comparing 11 candidates in the real tab bar. An independent reviewer, given only the comparison image, chose the same candidate and returned PASS.

## Changes

- `ui/Packages/DIPDesignSystem/Sources/DIPDesignSystem/Resources/Home.xcassets/HeroiconsOutlineCalendarCheck.imageset`: a new vector asset. It is the Heroicons v2 `outline/calendar` (24 grid, 1.5 stroke, `#B5B8C0`) with a check in the body drawn with the same 1.5 round stroke.
- `ui/Packages/DIPDesignSystem/Sources/DIPDesignSystem/Resources/Screens.xcassets/navigation_HeroiconsSolidCalendarCheck.imageset`: a new vector asset. It takes the Heroicons v2 `solid/calendar` outer contour as one filled tile (`#1E212B`). The outline's header line and the check are cut out of it at 1.5, the same width as the gaps in the solid gift.
- `home-assets.json`, `screen-assets.json`: provenance and sha256 entries for both assets.
- `DIPHomeComponents.swift` (`DIPHomeTab.asset`, `DIPFloatingNavigation`) and `DIPDuoShell.swift` (`DIPDuoRail`): the events tab uses the new pair. The events-only icon size (24 pt) is removed, so the tab now uses the same 30 pt bar / 28 pt rail frame as Home, Rewards and Profile, which are drawn on the same 24 grid.
- `ui/DIP/Features/Onboarding/Scenes/MemoriesScene.swift`, `docs/milestones/v2/ONBOARDING_SPEC.md`: the "My Events" row shown at accessibility sizes uses the SF Symbol `calendar.badge.checkmark`. The onboarding demo mini bar picks up the new asset through `DIPFloatingNavigation`.
- The ticket and 2x2 grid image sets are kept. They are original Figma prototype assets listed in the manifests.

## Validation

- `xcodegen` for `ui/project.yml`, then `xcodebuild build-for-testing -scheme DIP` (generic iOS Simulator, one derived-data folder, deleted afterwards).
- `xcodebuild test-without-building -only-testing:DIPTests/DemoTimingTests -only-testing:DIPTests/DemoStageLayoutTests -only-testing:DIPTests/DemoMiniBarTests` on an iPhone simulator: 9 passed. This includes `testMemories`.
- `swift test --package-path ui/Packages/DIPDesignSystem --filter PresentationTests`: 7 passed.
- Simulator screenshots in `--mock-member` mode:
  - iPhone, `--screen=home` and `--screen=events`.
  - iPhone Duo, closed and open postures.
  - Each before and after the change.
- Candidate exploration: a temporary, uncommitted `--events-icon=` launch switch rendered each candidate in the real tab bar.
  - 11 candidates: the current ticket, Heroicons calendar-days, Heroicons date-range, plain calendar, single day, bookmark, star, and four check variants.
  - The rasters were also checked at 1x, 2x and 3x next to the gift icon.
  - The switch and the candidate assets were removed before commit.
- Not run: `npm run check`, `npm run test:rules` and the full Swift suites (targeted tests only).
- `ui/ComponentPreview` does not build on main. `AdminPortalModel.swift` cannot find `AdminPortalSite` and `AdminPortalSignIn` in the Preview target. This existed before this change and is not touched here.

## Decisions

- Calendar with a check mark: it reads as "events I'm going to / went to", which covers both Active and Memories. A plain calendar, calendar-days or date-range only says "dates".
  - The star suggested favourites or rewards, which clashes with the Rewards tab.
  - The bookmark meant "saved" and was too small to read.
  - The check also keeps the tab apart from the plain calendar icon on the event date button.
- The selected icon is a filled tile with cut-outs: Home, Gift and Profile all use solid shapes with cut-outs when selected. Heroicons' own solid calendar is a hollow frame, which looked like a bold outline next to them.
  - The 1.5 header split matches the gap width in the solid gift.
  - It also puts the outline's header line in the same place, so the icon does not jump between states.
- Independent review (opus, comparison image only): it picked the same candidate, PASS. Minor, non-blocking notes:
  - The selected tile is the heaviest solid in the set, close to the gift.
  - The check sits about 1 pt above the centre of the solid body because it is placed to match the outline.
  - Testers might read a check as "task done". Confirm in the next round of testing.

## Handoff

- Ask testers whether the new icon reads as My Events in the next session.
- The comparison and before/after images are in the session scratchpad and were reported to the owner. They are not committed.
