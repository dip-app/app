# Work session

User: sandervonk
Date: 2026-12-10
Workstream: release-0.1.22
Status: handoff

## Summary
Version 0.1.22 for TestFlight. On top of 0.1.21 it ships #429 (Copy code as the reward sheet's bottom action), #431 (upcoming events always show a library cover), #432 (joined cards on Home, tab bar swipe fix), #433 (no points on joined cards, going count after the faces) and #434 (blurred joined cards). #430 is Debug-only.

## Changes
- ui/project.yml: MARKETING_VERSION 0.1.21 → 0.1.22.

## Validation
- #432 to #434 were checked in the iPhone 18 Pro Max simulator and with the DIPDesignSystem tests. None of them has run on a physical device yet.
- The Swift checks workflow on main fails to compile DIPToastTests.swift on the GitHub runner. It failed the same way before #432.

## Decisions
One build for all changes since 0.1.21, to keep TestFlight uploads infrequent.

## Handoff
Not uploaded yet. After this merges, upload with `scripts/testflight.sh --use-secrets` from a clean checkout of main, then distribute to team05 with `scripts/testflight-distribute.sh`. On a physical device, try fast swipes along the tab bar and the blurred joined cards.
