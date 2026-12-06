# Work session

User: sandervonk
Date: 2026-12-06
Workstream: duo-uitest
Agent: Claude
Status: completed

## Summary

Fixed the failing Duo layout UI test. It still expected the phone's floating bottom tab bar on the folded Duo, but on both Duo postures the four tabs now live in the navigation rail in the sensor column.

## Changes

- `ui/DIPUITests/DuoLayoutUITests.swift`: `testDuoKeepsTheBottomBarClearOfTheSensorIsland` is replaced by `testDuoKeepsTheTabsInTheRailAndContentClearOfTheSensorIsland`. It checks that:
  - the `duo.rail` exists
  - the four `home.tab.*` buttons sit in the sensor column, are hittable, and are at least 44 x 44 pt
  - folded, the header's profile button (`home.profile`) ends before the island
  - tapping a rail tab selects it
- Test only; no app change and no TestFlight build.

## Validation

- `DuoLayoutUITests` on the Claude-Duo simulator (iPhone19,4): passed folded and open. The capture test skips as designed.

## Decisions

- One posture-agnostic test rather than two, because the rail and its geometry are the same in both postures; the profile check only applies where the phone header is shown.

## Handoff

Nothing left: the Duo layout tests pass in both postures.
