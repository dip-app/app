# Work session

User: sandervonk
Date: 2026-12-10
Workstream: home-joined-cards
Status: completed

## Summary
Joined events now look different on Home, as agreed at the final-presentation meeting, and a quick swipe along the tab bar no longer leaves the app stuck on one page. A card for an event the member has joined gets a brand-purple outline and a filled purple "Joined" chip with a checkmark next to its points, so the events you are going to stand apart from the ones still open to join.

## Changes
- DIPPhotoEventCard: new `.joined(_:)` modifier. Joined cards draw a 3 pt #7B88FA outline inside the card and show a filled "Joined" chip in the reward row (the two chips share the row and shrink before they collide). The calendar-overlap badge moves down a row on joined cards. VoiceOver reads "Joined" in the card label. Reuses the existing `ds.eventCard.joined` string (en, es, tlh).
- DIPHomeScreen: `joinedEventIDs` parameter, applied to the phone carousel and the open-Duo grid.
- DIPPrototypeApp: passes the ids of My Events' upcoming list (the joined events that haven't ended, fixtures included).
- DIPSlidingPages: each animated page transition now finishes from its completion or a 0.6 s fallback, whichever comes first, and re-syncs the visible page. A fast swipe sets several tabs in a row; UIPageViewController could drop an interrupted completion, which left the pages frozen on one tab while the bar moved on. The catch-up transition starts on the next run-loop turn, because starting it inside the completion could leave the old page on screen.
- DIPFloatingNavigation: the dragged marker position is gesture state (it resets when the system cancels the drag), and lifting the finger selects the tab under it, so a flick that ends between two updates still lands where the finger is. The drag is now a high-priority gesture, so the tab button it started on no longer fires on release and undoes a one-tab swipe.

## Validation
- The app builds for the iPhone 18 Pro Max simulator; Home captured before and after in `--mock-member` (Cooking Class and Game Cafe are joined, Hike is not and is unchanged), in English and Spanish (screens/home-joined branch, not for merging).
- The Spanish capture first cut the points chip to "+2…"; the two chips now shrink evenly and both stay readable.
- `swift test` in DIPDesignSystem: passes.
- Not checked: the open-Duo grid on a device or simulator, and the live (non-mock) data path.
- `scripts/ios-i18n-check.py` passes.
- Tab bar swipes, driven as one-finger touch paths in the simulator. Before: a one-tab swipe snapped back to the starting tab, and a two-tab swipe moved the bar to Rewards with the page frozen on Profile. After: one-tab, two-tab and fast back-and-forth swipes all ended with the bar, header and page on the tab under the finger. Tapping a tab and tapping Join still work.
- Not checked: swipes on a physical device or with Reduce Motion on (the drag is off there, as before).

## Decisions
The chip sits in the reward row rather than above the title, so a three-line title still fits the fixed 205 pt card. The outline is drawn inside the card's clip so the carousel spacing does not change.

## Handoff
Rides the next batched TestFlight build; no backend change, so no deploy.
