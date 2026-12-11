# Work session

User: sandervonk
Date: 2026-12-11
Workstream: version-0.1.25
Status: completed

## Summary
Version 0.1.25 for the TestFlight build with the Strava code fix (dip-app/app#444).

## Changes
- ui/project.yml: MARKETING_VERSION 0.1.24 to 0.1.25.

## Validation
- Version bump only; the build is archived and uploaded with scripts/testflight.sh.

## Decisions
New marketing version per upload, as the TestFlight runbook asks.

## Handoff
Upload with scripts/testflight.sh --use-secrets, then distribute to team05 with scripts/testflight-distribute.sh.
