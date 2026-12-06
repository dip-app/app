# Work session

User: sandervonk
Date: 2026-12-06
Workstream: ops
Agent: Claude
Status: completed

## Summary

Merged #404 (ComponentPreview compiles AdminPortal.swift) and #405 (gpt-6-luna AI defaults, #260), then deployed `main` at `f30b2d81` to production `team05-dip`, following `docs/ops/deploy-runbook.md`. The deployed commit is tagged `deploy-20261206-1`. This log and the CURRENT_STATE.md section record the deploy, as runbook section 8 asks.

## Changes

- Production `team05-dip`: Firestore rules (unchanged, released again) and indexes; Storage rules (unchanged, released again); all 83 Cloud Functions updated. Hosting was not deployed.
- Git: squash merges `e6d61423` (#404) and `f30b2d81` (#405); tag `deploy-20261206-1` on `f30b2d81`.
- `CURRENT_STATE.md`: new section "Production deploy `deploy-20261206-1` (December 6, 2026)".

## Validation

- Pre-flight on Node 24.12: `npm ci`, `npm run check` and `npm run test:rules` (204/204) passed.
- Firestore: 20 composite indexes READY and 25 TTL policies ACTIVE (`gcloud firestore indexes composite list`, `gcloud firestore fields ttls list`).
- Functions plan: production had the same 83 functions as `gcp/functions/src/index.ts`, so the deploy deleted nothing; it ran without `--force`. All 8 `defineSecret` secrets exist in Secret Manager with enabled versions. All 83 functions are ACTIVE afterwards. Nine hit a Cloud Run write quota during the deploy and the CLI retried them successfully. Cloud Logging showed 0 runtime errors after the deploy.
- Env: `gcp/functions/.env.team05-dip` (gitignored, operator machine only) matched production's 17 env keys and values before and after the deploy. The values were compared without being printed.
- Smoke tests (runbook section 7, public endpoints): letsdip.work 200 with `noindex, nofollow`; AASA 200 `application/json`; `/e/<unknown>` 200 with `s-maxage=600`; `team05-dip.web.app/admin/` 301 to letsdip.work.

## Decisions

- Deployed from `main`: `feature/v2-combined` has no commits that aren't on `main`.
- Hosting was skipped: #404 and #405 change nothing Hosting serves, and the only hosting-related commit since the live December 1 release is #401's unused-code cleanup.
- Two production Firestore field overrides missing from the indexes file were kept (no `--force`).

## Handoff

- Check the App Check callables (including an AI draft on gpt-6-luna where AI is on) from the app or portal; curl cannot call them.
- The deploy needs `gcp/functions/.env.team05-dip` on the deploying machine. A clean checkout without it would clear the launch switches.
