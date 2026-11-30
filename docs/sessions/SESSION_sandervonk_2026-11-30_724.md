# Work session

User: sandervonk
Date: 2026-11-30
Workstream: testflight-0-1-10
Agent: Claude
Status: completed

## Summary

Bump the iOS marketing version to 0.1.10 for TestFlight, carrying the Full label contrast fix and specific load-failure copy from #383, and commit the shared polish quality bar so agent worktrees can read it.

## Changes

- ui/project.yml: MARKETING_VERSION 0.1.9 to 0.1.10.
- docs/design/quality-bar.md: the November 2026 polish quality bar (large text sizes out of scope by owner decision).

## Validation

- Archive and upload with scripts/testflight.sh --use-secrets after merge; check with scripts/testflight-distribute.sh --version 0.1.10 --list.

## Decisions

- New 0.1.N version per upload. Quality bar lives in the repo so worktrees see it.

## Handoff

Next TestFlight upload after this one is version 0.1.11.
