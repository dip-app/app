# Work session

User: sandervonk
Date: 2026-12-06
Workstream: Chat upload progress, weekly rewards preview, reward codes
Agent: none
Status: completed

## Summary
Three app features from the promo review: a real upload progress pill in event chats, a filled "Preview weekly rewards" button on Home, and per-member reward codes served by a new callable.

## Changes
- Chat: `DIPChatPhotoStatusPill` floats above the composer. It shows "Adding N photos" with stacked thumbnails, "K of N sent" and a progress bar; then "N photos added to the album" (opens the album) or "K of N sent · M failed" with Try again. Others' new photos use the same card style. Photo drafts in the thread show a small corner ring.
- Home: a filled `DIPButton` "Preview weekly rewards" under this week's challenge opens `DIPWeeklyRewardsPreviewSheet` (points pill + this week's reward cards, "See all rewards" switches to the Rewards tab). The points pill is shared as `DIPRewardsPointsPill`.
- Rewards: `getRewardCodesV1` returns `{id, code}` per reward. Code = SHA-256 of `dip.reward-code.v1:<rewardId>:<uid>`, first 50 bits in Crockford base32, formatted XXXXX-XXXXX. The app computes the same code locally, shows it at once, and replaces it with the server's. The static code is gone. The Show code popup's "3 months free" line is now "Strava is a registered trademark of Strava, Inc."

## Validation
- `npm run check` (contracts, i18n, typecheck, unit tests) passes.
- New unit tests: rewards.test.ts, ChatPhotoStatusTests, DIPRewardCodeTests (shared vector challenge-strava + test-user-1 = QG88C-0TP7S).
- New UI test: WeeklyRewardsPreviewUITests; PromoInteractionsUITests checks the disclaimer.

## Decisions
- The callable needs sign-in only and reads or writes nothing.
- Rewards stay mock content; the preview sheet says so.

## Handoff
Deploy functions to create getRewardCodesV1.
