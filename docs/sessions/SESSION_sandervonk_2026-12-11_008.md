# Work session

User: sandervonk
Date: 2026-12-11
Workstream: teams
Status: handoff

## Summary
The public share page marks team-only events with the app's mint team chip on the cover, listing every team. Records the team release that went out earlier today.

## Changes
- Share page (`gcp/functions/src/modules/share`): reads `teamIds` and `teamNames`, and shows a chip top left on the cover when the event has teams ("Team" when no name is known). Names are cleaned, cut at 40 characters and escaped. The link preview tags are unchanged.
- Tests: one new case in `gcp/tests/unit/share-page.test.ts`.
- Docs: `docs/design/share-links.md`, `docs/contracts/data-ownership.md`, `docs/ops/deploy-runbook.md`, `CURRENT_STATE.md` (also the `deploy-20261211-3` release).

## Validation
- `npm run check`: pass. Share page unit tests: 24 pass.
- Looked at the rendered page at phone width with one team and with four long team names.

## Decisions
- Links to team-only events open for anyone who has them, because links must work without signing in (owner decision). The chip says who the event is for.
- The page lists every team; the app shortens three or more to "Design +2" because its chip has one line.

## Handoff
Deploy `eventSharePageV1` only, then open a team event's share link; a cached page can take up to 10 minutes to change. Known gap: `setRsvpV1` and `sendInviteV1` do not check `audience`.
