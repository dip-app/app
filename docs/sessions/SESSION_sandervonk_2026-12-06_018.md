# Work session

User: sandervonk
Date: 2026-12-06
Workstream: toast-component
Status: completed

## Summary
Confirmations use one shared, on-brand toast. Quick invites share a single toast that names everyone ("Invites sent to Alex and Jordan."). Once the weekly challenge reward is unlocked, the challenge page's gift pill reads "View unlocked rewards" and opens the reward code.

## Changes
- DIPDesignSystem DIPToast.swift: DIPToast (ink or light capsule with optional faces, icon or Undo action), DIPToastIcon, DIPToastFaces and the dipToast modifier (shared motion, VoiceOver announcement, auto-dismiss). Documented in docs/design/components.md.
- Invite sheet: invites sent while the toast shows join it; the names and faces grow and the timer restarts. New key invite.toast.sentMany (en, es).
- Album, photo comments, invitations, calendar (Undo) and the onboarding demo toasts use DIPToast.
- Challenge page: "View unlocked rewards" (challenge.viewUnlockedRewards) opens DIPRewardCodeSheet once the reward is unlocked (fixture members, same rule as the Rewards tab); otherwise "Preview weekly rewards" opens the preview sheet. DEBUG flag --challenge-rewards-locked shows the locked state.
- Tests: DIPToastTests; PromoInteractionsUITests.testQuickInvitesShareOneToast; WeeklyRewardsPreviewUITests launches locked and adds testViewUnlockedRewardsOpensTheRewardCode.

## Validation
- DIPToastTests, PromoInteractionsUITests and WeeklyRewardsPreviewUITests pass on Sim-DIP (iPhone 18 Pro).
- Onboarding People demo checked at the sent and going toasts.
- scripts/ios-i18n-check.py passes.

## Decisions
The demo toast uses the real DIPToast (48 pt with a success icon) so the tour matches the app.

## Handoff
Rides the next TestFlight batch.
