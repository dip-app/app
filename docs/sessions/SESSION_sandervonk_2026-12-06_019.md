# Work session

User: sandervonk
Date: 2026-12-06
Workstream: release-0.1.21
Status: completed

## Summary
Version 0.1.21 for TestFlight. On top of 0.1.20 it ships #425 (bottom action sizing), #426 (80 pt for the bottom action only; See all rewards in the bar slot) and #427 (shared toast; View unlocked rewards on the challenge page).

## Changes
- ui/project.yml: MARKETING_VERSION 0.1.20 → 0.1.21.

## Validation
- The changes in this release were tested in #426 and #427 (DIPUITests, DIPToastTests, i18n check).
- Uploaded with scripts/testflight.sh and distributed with scripts/testflight-distribute.sh.

## Decisions
#425 to #427 go out together in one build instead of separate releases, as requested, to keep TestFlight uploads infrequent.

## Handoff
0.1.21 is on TestFlight for the team05 group.
