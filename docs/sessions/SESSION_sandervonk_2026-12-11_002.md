# Work session

User: sandervonk
Date: 2026-12-11
Workstream: rewards-redeem
Status: completed

## Summary
Members can redeem a mock reward. Opening a reward's code redeems it once, saves it to the member's account with their own placeholder code, and the Rewards card then reads Redeemed on every device.

## Changes
- Contracts: RedeemRewardRequest, RewardRedemption and RedeemRewardResponse, with the TypeScript and Swift models regenerated.
- redeemRewardV1: one transaction creates `users/{uid}/rewardRedemptions/{rewardId}` with the member's code and the server time, or answers the saved record with `alreadyRedeemed: true`.
- Firestore rules: a member can read their own redemptions; no client can write them.
- Rewards tab and code sheet: the tag changes from Unlocked to Redeemed, and the sheet shows the redemption date. If saving fails, the code can still be copied and a Try again line appears.
- Fixture members redeem in memory for the app session.

## Validation
- `npm run check` passes (1850 unit tests pass, 6 skipped, none fail).
- `gcp/tests/rules/reward-redemptions.test.ts`: 3 pass on the Firestore emulator.
- `swift test`: DIPCore 367 XCTest tests and the Swift Testing suites pass; DIPContracts passes.
- The app builds, and the UI tests testUnlockedChallengeRewardShowsItsCode and testViewUnlockedRewardsOpensTheRewardCode pass on the iPhone 18 Pro Max simulator.

## Decisions
Show code is the redeem action, so there is no separate confirmation step. Redemptions are written only by the callable, and redeeming again returns the first record unchanged. Codes stay placeholders and do not spend points.

## Handoff
Deploy the Firestore rules and redeemRewardV1 after merging. Members see the Redeemed state once they have an app build with this change.
