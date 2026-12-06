# Work session

User: sandervonk
Date: 2026-12-06
Workstream: bottom-action-placement
Status: completed

## Summary
Only the page's bottom action uses the 80 pt bar size; in-page pills are back to 50 pt. "See all rewards" in the weekly rewards sheet now sits exactly where the bottom bar sits on every other screen.

## Changes
- ui/DIP/Features/Shared/DIPActionPill.swift, DIPDetailComponents.swift, Challenge/DIPChallengeDetailsScreen.swift: Invite Others, Share Event, Join, Directions, Leave and Preview weekly rewards are back to the 50 pt pill (40 pt circle, 20 pt glyph, 14 pt label). `DIPActionPill.Size` is removed.
- ui/DIP/Features/Onboarding/Scenes/PeopleInviteScene.swift, DiscoverJoinScene.swift, DIPCore PeopleInviteTimeline.swift: the demo page offsets, the "+ More" pulse, the ghost target, the fourth avatar slot and the callout anchor are back to their values before #425.
- ui/DIP/Features/Rewards/DIPWeeklyRewardsPreviewSheet.swift: See all rewards is an overlay that ignores the bottom safe area and is placed with `DIPFloatingNavigation.standardInsets`, measured from the screen rather than the sheet. At the medium detent the sheet floats about 11 pt above the bottom edge and 8 pt in from the sides, so those gaps are subtracted; at the large detent the insets are unchanged. The bar is therefore centred 61 pt above the screen's bottom edge with 20 pt side insets, the same spot as Join the Activity. Behind it is `DIPEdgeFade.floatingBar` (the app bar's fade) instead of a white strip. The scrolled content has room for the bar plus 20 pt.

## Validation
- On Sim-DIP (iPhone 18 Pro): the sheet's bar matches Join the Activity's position on the event page at the medium and large detents.
- DIPUITests pass.

## Decisions
The 80 pt size belongs to the bar in the floating navigation slot only (Join the Activity, Activity Chat, Add your entry, See all rewards in the sheet). Pills inside a page keep the regular size.

## Handoff
Rides the next TestFlight batch.
