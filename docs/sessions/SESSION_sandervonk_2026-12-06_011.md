# Work session

User: sandervonk
Date: 2026-12-06
Workstream: release
Agent: Claude
Status: completed

## Summary

Recorded the Hosting deploy `deploy-20261206-5` of promo batch 3 (#416) and bumped the iOS marketing version to 0.1.18 for TestFlight. That build carries the Duo rail's promo bell and its animated badge.

## Changes

- CURRENT_STATE.md: deploy note for `deploy-20261206-5` (Hosting site `letsdip`, the admin portal with the Overview's Dipbot "Next up" pill).
- ui/project.yml: MARKETING_VERSION 0.1.17 to 0.1.18.

## Validation

- Admin lint, typecheck and `vitest` (820 passed) on `main` before the build.
- The live build config matched the live bundle value for value (compared without printing).
- The landing page, `robots.txt` and `sitemap.xml` were byte-identical to live.
- After the deploy:
  - the portal pages and images return 200
  - the portal is `noindex`
  - AASA is OK
  - the new pill is in the live bundle
- After this merges, archive and upload with `scripts/testflight.sh --use-secrets` from a clean checkout of main, then check with `scripts/testflight-distribute.sh --version 0.1.18 --list`.

## Decisions

- **Manual Hosting deploy.** CI still skips the deploy, because the `FIREBASE_SERVICE_ACCOUNT_TEAM05_DIP` secret is not set.

## Handoff

The next TestFlight upload is version 0.1.19.
