# Work session

User: sandervonk
Date: 2026-12-06
Workstream: promo-batch-2
Agent: Claude
Status: completed

## Summary

Second batch of features from the promo video. It adds an invite-sent toast, an unlocked challenge reward with a "Show code" sheet on Rewards (preview content), hearts on album photo tiles, a daily "Challenge ends tomorrow" push for members who have not submitted yet, deep links so challenge pushes open the challenge, and promo motion: the participation count ticks, faces pop in, and filtered events animate out. It also folds in review fixes: the idle chat no longer runs a typing timeline, and Klingon (tlh) now has the `album.error.notStarted` string.

## Changes

- iOS:
  - `DIPInviteSheet` sent toast.
  - `DIPRewardsScreen` challenge reward card and `DIPRewardCodeSheet`, plus a `DIPGiftStyle.challengeReward` style.
  - `DIPAlbumScreen` tile hearts, using the shared `reactions` collection.
  - `DIPShareLink.challengeID(from:)`, wired through the push payload, `PushCoordinator`, `EventLinkInbox`, `DIPApp`, `DIPMemberHome` and the prototype router.
  - Motion in `DIPMediaStack`, `DIPChallengeCard` and the Home cards.
  - The typing timeline only runs while someone is typing.
  - en/es strings for all new text.
- Backend:
  - The `sendChallengeEndingPushes` scheduler runs daily at 10:00 America/New_York. It targets active members who have no submission for a challenge that ends tomorrow, uses the challenges category and a `challenge_ending` receipt, and has en/es copy.
  - New collection-group index on `challenges` (type, endDate).
  - Contracts: `challenge_ending` is added to the push data type enum.
- Rules: reactions use `reactionWindowOpen(targetType)`. Messages close 24 h after the event ends; photos open at the event's start and never close; cancelled events are denied.
- Docs:
  - push catalog, push trigger and preference notes, callables, data ownership, deploy and APNs runbooks
  - `docs/design/motion.md`
  - `ui/DIP/Features/Chat/README.md`
- Tests:
  - `DIPUITests/PromoInteractionsUITests`
  - challenge-link push tests
  - challenge-ending unit and integration tests
  - reaction rules tests
  - contract cases

## Validation

- **Backend, Node 24.12:**
  - `npm run check`: 1816 passed, 0 failed.
  - `npm run test:rules`: passed.
  - `npm run test:contracts`: 64 passed.
  - Challenge-ending integration tests: 7 of 7 passed.
- **iOS:**
  - DIPTests: 350 passed, 2 skipped.
  - `PromoInteractionsUITests`: 3 passed.
  - DIPCore `swift test`: 358 XCTest and 33 Swift Testing tests passed.
  - DIPDesignSystem `swift test`: 41 passed.
  - ComponentPreview: build-only passed.
- **i18n:** `ios-i18n-check` OK (1195 keys).
- **Simulator screenshots** (English and Spanish), pushed to the orphan branch `screens/batch-2`: rewards unlocked, show code, invite toast, album hearts.

## Decisions

- The challenge reward is preview content: no rewards backend exists yet. It is hidden from members who have live event data, and the code sheet says it is not connected.
- Album and chat share one reaction document per member and item, so a heart given in one place shows in both.
- The photo-added push caps already apply (10 per hour, 40 per day, hourly batching, off by default), so they are unchanged.
- The challenge route resolves ids the member's challenge feed knows, which today is only the current challenge. A push for an older challenge opens the page's "unavailable" state.

## Handoff

- **Deploy order:** the `challenges` index first, then the Firestore rules, then functions (`sendChallengeEndingPushes`).
- **Release:** TestFlight 0.1.17 carries the iOS side.
- **Not built yet:** Admin Insights and the Duo bell badge.
