# Work session

User: sandervonk
Date: 2026-12-06
Workstream: ops
Agent: Claude
Status: completed

## Summary

Merged #411 (chat photos, reactions and typing), then deployed its backend to `team05-dip` from `main` at `42dfcdf1`: Firestore rules, Storage rules and `finalizeEventPhotoV1`. The deployed commit is tagged `deploy-20261206-3`.

## Changes

- Production `team05-dip`: Firestore rules (`chatReactions`, `typing`), Storage rules (uploads open at the activity start), `finalizeEventPhotoV1` updated. No other function, index or hosting change.
- Git: squash merge `42dfcdf1` (#411); tag `deploy-20261206-3`.
- `CURRENT_STATE.md`: a short deploy note.

## Validation

- Pre-flight on Node 24.12: `npm run check` and `npm run test:rules` (218/218) passed on the same tree as the merge; #411's PR checks all passed.
- `gcp/functions/.env.team05-dip` matched the live function's env before the deploy (17 keys, no mismatches; compared without printing values). The copy was deleted afterwards.
- The function is ACTIVE after the deploy with no ERROR logs in the following minutes.

## Decisions

- Single-function deploy (`--only functions:dip:finalizeEventPhotoV1`). The other function file in #411 (`socialTriggers.ts`) changed only a comment.
- `firestore:indexes` returned HTTP 409 for the `users` (`companyId`, `interestTagIds` array-contains) index, which already exists and is READY in production. #411 did not change indexes, so only `firestore:rules` was released.

## Handoff

- The 409 on `firestore:indexes` will repeat on the next index deploy; it looks like the CLI not matching the existing array-contains index. Check it before the next real index change.
- The app side ships in 0.1.16.
