# Work session

User: sandervonk
Date: 2026-12-05
Workstream: ios
Agent: Claude
Status: completed

## Summary

Follow-up to the Swift cleanup in #400: remove two of its "kept but suspicious" leftovers that are dead code. The `DIPMemberHome` factories it flagged are read (line 117 to 119), so they stay.

## Changes

- `FirebaseEventReadSource`: drop the stored `auth`, which nothing read (the static factory still uses its `auth` argument for the listener and current uid).
- `DIPEventDetailsScreen.metadataRow`: drop the unused `title:` parameter and the four unlocalized English literals passed to it.

## Validation

- `python3 scripts/ios-i18n-check.py` passes. Swift build and DIPTests run on the Mac before the PR (no Xcode in the cloud session).

## Decisions

- Design-system APIs without callers (`DIPAssignedAvatar`, `DIPHaptics.prepare`) and spec tables stay: they are public package API or documentation, not leftovers.

## Handoff

- Nothing left after the PR merges.
