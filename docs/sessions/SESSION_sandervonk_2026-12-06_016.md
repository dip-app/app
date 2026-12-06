# Work session

User: sandervonk
Date: 2026-12-06
Workstream: bottom-action-sizing
Status: completed

## Summary
Every action near the bottom of a page now has the same height as the bottom action (Activity Chat, 80 pt). This covers the event page's action row, the challenge page's Preview weekly rewards pill, and the See all rewards action in the weekly rewards sheet.

## Changes
- ui/DIP/Features/Rewards/DIPWeeklyRewardsPreviewSheet.swift: See all rewards uses the shared bottom-bar pill (DIPFloatingNavigation with a DIPBottomBarAction, accent, navigate, no tabs), the same as the challenge submission sheet. The identifier is still `rewards.preview.seeAll`.
- ui/DIP/Features/Shared/DIPActionPill.swift: new `size` with two values. `.regular` is 50 pt, for the Goal and Reward info pills. `.bar` is 80 pt with a 70 pt circle, a 30 pt glyph and a 16 pt label that stays on one line and shrinks to fit.
- ui/DIP/Features/Shared/DIPDetailComponents.swift: Invite Others, Share Event, Join, Directions and the text-only Leave pill use the bar size.
- ui/DIP/Features/Challenge/DIPChallengeDetailsScreen.swift: Preview weekly rewards uses the bar size.
- ui/DIP/Features/Onboarding/Scenes/PeopleInviteScene.swift, DiscoverJoinScene.swift, DIPCore PeopleInviteTimeline.swift: the demo pages sit 30 pt higher so the taller row clears the invite chip, the "Joined" callout and the mini bar. The pulse ring, the ghost's "+ More" target, the fourth avatar slot and the callout anchor move with the page.

## Validation
- On the Mac (Sim-DIP, iPhone 18 Pro): checked the event page, the People demo frozen at 3.7 s and the Discover demo frozen at 6 s. Labels fit on one line, and the chip, callout and pointers line up.
- DIPTests, all DIPUITests and the DIPCore package tests pass.
- scripts/ios-i18n-check.py passes.

## Decisions
At 17 pt, "Invite Others" and "Share Event" wrapped to two lines next to the 70 pt circle. The labels are now 16 pt on one line and shrink to fit (down to 0.75), with a 10 pt side inset.

## Handoff
This rides the next TestFlight batch. 0.1.20 was already uploaded from 3523108a.
