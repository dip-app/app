# Work session

User: sandervonk
Date: 2026-12-02
Workstream: testflight-0-1-12
Agent: Claude
Status: completed

## Summary

Bump the iOS marketing version to 0.1.12 for TestFlight, carrying the Home interest-chip filters and Clear filters chip (#392).

## Changes

- ui/project.yml: MARKETING_VERSION 0.1.11 to 0.1.12.

## Validation

- Archive and upload with scripts/testflight.sh --use-secrets after merge; check with scripts/testflight-distribute.sh --version 0.1.12 --list.

## Decisions

- New 0.1.N version per upload.

## Handoff

Next TestFlight upload after this one is version 0.1.13.
