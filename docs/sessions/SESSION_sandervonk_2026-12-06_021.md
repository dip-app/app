# Work session

User: sandervonk
Date: 2026-12-06
Workstream: copy-code-bar
Status: completed

## Summary
Copy code is the reward code sheet's main action: the 80 pt accent bar pill, in the same spot as the bottom bar on every other screen. Copying now feels alive: the ticket springs in, pops and wiggles on copy, its border turns solid with a light tint and a check badge bounces in, with a success haptic.

## Changes
- ui/DIP/Features/Shared/DIPSheetBottomBar.swift: new shared sheet bottom bar holding the placement from #426 (measured from the screen, with the app bar's fade).
- ui/DIP/Features/Rewards/DIPWeeklyRewardsPreviewSheet.swift: uses DIPSheetBottomBar.
- ui/DIP/Features/Rewards/DIPRewardsScreen.swift: DIPRewardCodeSheet's Copy code (rewards.code.copy, doc.on.doc) is the bar pill; it turns to "Copied" with a checkmark. The ticket animation respects Reduce Motion.
- ui/DIPUITests/PromoInteractionsUITests.swift: the reward code test checks the bar button turns to Copied.

## Validation
- PromoInteractionsUITests and WeeklyRewardsPreviewUITests pass on Sim-DIP (iPhone 18 Pro). The album heart test timed out once on a cold launch and passed on rerun.
- On the iPhone 18 Pro Max at the medium detent: title, trademark line, ticket and footnote sit above the bar, the bar matches the event page's bar position, and the check badge is not clipped.

## Decisions
The sheet bar placement lives in one shared view so every sheet with a main action lines up with the app bar.

## Handoff
Ships in TestFlight 0.1.21.
