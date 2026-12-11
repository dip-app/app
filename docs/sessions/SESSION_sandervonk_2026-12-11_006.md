# Work session

User: sandervonk
Date: 2026-12-11
Workstream: teams
Status: handoff

## Summary
Team-only events across backend, admin portal and docs. An event can target teams; only members of those teams (plus organizers and anyone already joined) can read it, enforced by Firestore rules on a server-written `audience` field. Dipbot can plan for a team using that team's interests. The iOS side is in SESSION_sandervonk_2026-12-11_004 and is merged into this branch. Nothing is deployed.

## Changes
- Contracts (`contracts/v1/models.schema.json`, regenerated `gcp/functions/src/generated/models.ts`): Event `teamIds`, `teamNames`, `audience`; `teamIds` on CreateEventRequest, UpdateEventRequest and the Dipbot requests; GetTeamInterestCountsRequest/Response.
- Organizer (`gcp/functions/src/modules/organizer`): `createEventV1`/`updateEventV1` accept top-level `teamIds` (at most 10, `TEAM_NOT_FOUND` for unknown or archived teams), store `teamNames` and `audience` (`["all"]` or the team ids, rewritten on every update), audit team changes.
- Dipbot (`gcp/functions/src/modules/ai`): `getEventIdeaContextV1`, `getEventIdeaSuggestionsV1`, `getDipbotIdeasV1`, `generateEventDraftsV1` take an optional team scope; member counts and interests come from team members at request time; team-scoped caches live next to the company-wide ones. New `getTeamInterestCountsV1` (`event.manage`).
- Rules and indexes (`gcp/firestore.rules`, `gcp/firestore.indexes.json`): event get/list, going RSVPs, album photos and photo comments follow `audience`; new `events (companyId, status, audience array-contains, startTime)` index.
- `scripts/backfill-event-audience.mjs`: dry-run-first backfill of `audience` for existing events.
- Admin portal (`apps/admin`): team picker on Members, Teams field on the event form (tag counts switch to the selected teams), Dipbot team scope in the Ideas header, See teams button on the Events table, mint team accent, refreshed icons; en/es strings.
- Tests: `gcp/tests/unit/ai-team-scope.test.ts`, `gcp/tests/unit/organizer-event-teams.test.ts`, `gcp/tests/rules/events-audience.test.ts`, `gcp/tests/integration/organizer-audience-store.test.ts`, admin `EventTeams`, `TeamPicker`, `membersTeams` and `teamPicker` tests.
- Docs: `docs/contracts/callables.md`, `admin.md` (permission row and data model), `data-ownership.md` (new Team-only events section), `docs/ops/deploy-runbook.md` section 10 (release order), `CURRENT_STATE.md`.

## Validation
- `npm run check:generated`: passes.
- `npm run test:contracts`: 69 pass, 0 fail.
- `node --import tsx --test` on the two new unit test files: 30 pass, 0 fail.
- `python3 scripts/check-docs.py` and `python3 scripts/session-log.py check --base origin/main`: pass.
- Not run in this session's docs pass: the full `npm run check`, `npm run test:rules` (no Firebase CLI in this environment), `npm run test:organizer:integration` and the admin vitest suite. Run them before merging.

## Decisions
- Team accent: mint `#33D6A6` with ink text, shared by the app and the admin portal.
- On New event, Teams is a form field above Tags, not a header button: it directly changes the tag counts below it, and one field avoids two controls for one value.
- Dipbot's team scope sits in the Ideas header, as suggested.
- On the Events table, team events show a filled accent See teams button in place of Attendees; the Attendees link moves inside its popover.
- Team counts are computed at request time from member documents; no stored per-team aggregates to keep in sync.
- Visibility is enforced server-side: a server-owned `audience` field plus rules, so the feed filter is not just a client choice. A member's own RSVP keeps an event readable when its teams change.

## Handoff
Pending deploy, in this order (runbook section 10): backfill `audience` (dry run, then `--apply`), deploy Firestore indexes and wait until built, deploy functions (then rerun the backfill dry run), upload TestFlight 0.1.23 (`MARKETING_VERSION` in `ui/project.yml` is still 0.1.22), deploy Firestore rules, deploy Hosting (admin). Builds 0.1.22 and earlier lose the Home feed once the rules ship. Known gap: `setRsvpV1`, `sendInviteV1` and the share page do not check `audience`.
