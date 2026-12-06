# Work session

User: sandervonk
Date: 2026-12-06
Workstream: release
Agent: Claude
Status: completed

## Summary

Bump the iOS marketing version to 0.1.16 for TestFlight. This build carries chat photos, double-tap hearts, reactions and the typing row (#411). Its backend (Firestore and Storage rules, `finalizeEventPhotoV1`) is already live as `deploy-20261206-3`.

## Changes

- ui/project.yml: MARKETING_VERSION 0.1.15 to 0.1.16.

## Validation

- After this merges, archive and upload with `scripts/testflight.sh --use-secrets` from a clean checkout of main, then check with `scripts/testflight-distribute.sh --version 0.1.16 --list`.

## Decisions

- Each upload gets a new 0.1.N version. App Store Connect assigns the build number on upload.

## Handoff

The next TestFlight upload after this one is version 0.1.17.
