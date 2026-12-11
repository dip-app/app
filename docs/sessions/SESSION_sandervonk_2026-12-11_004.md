# Work session

User: sandervonk
Date: 2026-12-11
Workstream: copy-avatars
Status: completed

## Summary
The Copy code button on the reward code sheet shows the turning member avatars in its white circle instead of the copy icon.

## Changes
- DIPRewardCodeSheet: the bottom-bar action uses the existing `showsProgress` avatars until the code is copied, then the check as before.

## Validation
- The app builds and testUnlockedChallengeRewardShowsItsCode passes on the iPhone 18 Pro Max simulator.

## Decisions
Reuses the shared bar's avatar indicator, so there is no new component or tap animation. Reduce Motion shows one still face.

## Handoff
App change only; nothing to deploy.
