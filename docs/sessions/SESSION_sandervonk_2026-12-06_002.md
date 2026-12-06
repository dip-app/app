# Work session

User: sandervonk
Date: 2026-12-06
Workstream: release
Agent: Claude
Status: completed

## Summary

Bump the iOS marketing version to 0.1.15 for TestFlight. This build carries the Swift dead-code cleanup (#406) and the ComponentPreview build fix (#404).

## Changes

- ui/project.yml: MARKETING_VERSION 0.1.14 to 0.1.15.

## Validation

- After this merges, archive and upload with `scripts/testflight.sh --use-secrets` from a clean checkout of main, then check with `scripts/testflight-distribute.sh --version 0.1.15 --list`.

## Decisions

- Each upload gets a new 0.1.N version. App Store Connect assigns the build number on upload.

## Handoff

The next TestFlight upload after this one is version 0.1.16.
