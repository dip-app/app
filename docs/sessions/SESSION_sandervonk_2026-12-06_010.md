# Work session

User: sandervonk
Date: 2026-12-06
Workstream: promo-batch-3
Agent: Claude
Status: completed

## Summary

This is the last batch of promo items: admin Insights as the commercial shows it, and the Duo rail's bell badge.

I checked the portal against the promo's S6 insights scene. Almost everything was already on main:
- the Overview's "Last 7 days" tiles with bar sparklines
- Needs attention
- Coming up, with "going" meters and the Full chip
- "Top events by attendees"
- the Events table sorted by Going, with full events on top

What was missing was the Dipbot "Next up: Recipe Swap Week · Perfect fit" pill. It is now on the Overview.

On the iPhone Duo, the rail's bell now uses the promo's ringing bell, and its unread badge animates.

## Changes

- **Admin `Overview.tsx`:** new `DipbotNextUp`, a pill above Shortcuts in Needs attention.
  - It shows Dipbot's first stored idea and its fit label as an outline chip, and links to `/ideas/`.
  - `overview/page.tsx` loads the ideas with `dipbotIdeas({ mode: "load" })` for roles with `ai.generate`. That mode only reads the stored ideas: no model run and no credits. Refresh reloads it with the rest of the page.
  - The pill is hidden while loading, when Dipbot is off, when there are no ideas, and on failure.
  - en/es strings `overview.nextUp.label` and `overview.nextUp.aria`.
  - Styles are in `_interests.scss`.
  - The README's Overview row is updated.
- **iOS `DIPDuoShell.swift`:**
  - The rail bell uses the header's `HeroiconsOutlineBellAlert` glyph instead of the plain SF `bell`.
  - The badge count ticks (`numericText`) and pops in with a spring. Reduce Motion uses a short fade.
- **Design system:** removed the white background `<rect>` from `HeroiconsOutlineBellAlert.svg`, a Figma export artifact. It showed as a white box on the dark rail. The header bell sits on a white capsule, so it looks the same.
- **Tests:**
  - new `DipbotNextUp.test.tsx`: content, link, hidden states, Spanish
  - `OverviewRefresh.test.tsx` stubs `dipbotIdeas`

## Validation

- Admin:
  - `vitest`: 820 passed, 2 skipped.
  - `tsc --noEmit` and `eslint src` are clean.
  - `npm run check:admin-i18n` OK (2235 keys).
- iOS:
  - Build for the iPhone Duo simulator passed.
  - DIPTests: 350 passed, 2 skipped.
  - `ios-i18n-check` OK.
- `DuoLayoutUITests.testDuoKeepsTheBottomBarClearOfTheSensorIsland` fails on this simulator. It fails the same way with main's `DIPDuoShell.swift`, so it was not caused by this change: the folded Duo now shows the side rail, while the test still expects a bottom bar.
- Screenshots on the orphan branch `screens/batch-3`:
  - portal Overview with the Next up pill, at 1440 wide
  - Events sorted by Going, at 1440 wide
  - the open Duo with the album and the rail bell

## Decisions

- Admin Insights already matched the promo, so I added only the missing piece, and nothing on the ranking or tiles changed.
- The pill never calls `auto` or `refresh`, so opening the Overview never spends Dipbot credits.

## Handoff

- **Deploy:** the portal goes out through Firebase Hosting, built with the live config.
- **TestFlight:** the iOS change ships as 0.1.18.
- **Follow-up:** update `DuoLayoutUITests` for the folded side rail.
