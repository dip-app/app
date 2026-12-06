# Work session

User: sandervonk
Date: 2026-12-06
Workstream: deploy-6
Agent: none
Status: completed

## Summary

Deployed the #420 functions changes to `team05-dip` as `deploy-20261206-6`, and recorded the deploy.

## Changes

- `CURRENT_STATE.md`: deploy note for `deploy-20261206-6`.
- `docs/ops/deploy-runbook.md`: the Functions step uses Node 22, which matches the `nodejs22` runtime. Under Node 20, npm skips the optional `@google-cloud/firestore` 9.4 (it needs Node >=22), and the predeploy build fails.

## Validation

- 84 functions updated and ACTIVE, none created or deleted.
- Env values matched production before and after, compared without printing.
- The only ERROR logs were Cloud Run write-quota errors on five functions mid-deploy. The CLI retried them, and they show updated.

## Decisions

- Deployed with Node 22 instead of 20, for the reason above.

## Handoff

Nothing left. Rollback target: `deploy-20261206-6`.
