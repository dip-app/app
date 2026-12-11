# Work session

User: sandervonk
Date: 2026-12-11
Workstream: strava-card-code
Status: completed

## Summary
On TestFlight 0.1.24, tapping the Strava card showed a "mock preview" alert instead of the code. Live members now see the unlocked Strava challenge reward, and the Strava discount card opens the code sheet too.

## Changes
- DIPPrototypeApp: the Rewards tab, weekly rewards preview and the challenge page's View unlocked rewards no longer hide the challenge reward from live members.
- DIPRewardsScreen: the Strava discount card opens DIPRewardCodeSheet (reward id "strava", which redeemRewardV1 accepts) with the Strava trademark line.
- The raffle and other discount cards show "Coming soon." The "This is a mock preview…" text is removed from the app and the string catalog (en, es).

## Validation
- `python3 scripts/ios-i18n-check.py` passes and the app builds.
- UI tests pass: testUnlockedChallengeRewardShowsItsCode and both WeeklyRewardsPreviewUITests tests.

## Decisions
The live points balance is unchanged. The Strava discount card keeps its "20% off" tag after redeeming; only the challenge card switches to Redeemed.

## Handoff
App change only. Needs a new build to reach TestFlight.
