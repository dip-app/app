# Work session

User: sandervonk
Date: 2026-12-03
Workstream: testflight-0-1-14
Agent: Claude
Status: completed

## Summary

Bump the iOS marketing version to 0.1.14 for TestFlight, carrying the calendar-with-check My Events tab icon (#399) and the Swift cleanup (#400).

## Changes

- ui/project.yml: MARKETING_VERSION 0.1.13 to 0.1.14.

## Validation

- Archive and upload with scripts/testflight.sh --use-secrets after merge; check with scripts/testflight-distribute.sh --version 0.1.14 --list.

## Decisions

- New 0.1.N version per upload.

## Handoff

Next TestFlight upload after this one is version 0.1.15.
