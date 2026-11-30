# Work session

User: sandervonk
Date: 2026-11-30
Workstream: testflight-0-1-11
Agent: Claude
Status: completed

## Summary

Bump the iOS marketing version to 0.1.11 for TestFlight, carrying the in-app Admin portal (#390) for admins and organizers.

## Changes

- ui/project.yml: MARKETING_VERSION 0.1.10 to 0.1.11.

## Validation

- Archive and upload with scripts/testflight.sh --use-secrets after merge; check with scripts/testflight-distribute.sh --version 0.1.11 --list.

## Decisions

- New 0.1.N version per upload. The /admin/handoff/ page is deployed to Hosting before this build ships.

## Handoff

Next TestFlight upload after this one is version 0.1.12.
