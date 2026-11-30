# Work session

User: sandervonk
Date: 2026-11-30
Workstream: ops-demo-content-seed
Agent: Claude (Opus)
Status: completed

## Summary

Filled the production demo company "Developer Team" (team05-dip, pNVpp3OusRvgfUV8hv5R) with six weeks of upcoming content and demo activity, then saved the tool as a reusable operator script. Owner decisions during the session: notifications are fine for the demo company, its accounts are demo accounts, synthetic demo members may be added, and lively activity (RSVPs, attendance, albums, comments, chat, theme entries, points) is wanted. No other company was touched. No deploys, rules or credential changes.

## Changes

- `gcp/scripts/seed-demo-company.ts`: dry run by default; `--apply`, `--manifest`, `--only`, `--undo`. Runs the callables' application code (createEvent, createChallenge, setRsvp, recordAttendance, finalizeEventPhoto, submitChallenge, approveChallenge) as the named admin or as synthetic members, with injected clocks for past activity. Venues come from Google Places at run time; photos are Pixabay photos fetched by id.
- `gcp/scripts/demo-content/developer-team-winter-2026.ts`: 16 synthetic members, 18 upcoming events (Dec 1 2026 to Jan 9 2027), 6 weekly themes (weeks of Nov 30 to Jan 4), activity on 8 existing past events, and entries on three themes.
- `docs/ops/seed-data.md`: script row.

Production run (manifest kept outside the repo at `dip-app-backups/demo-seed-created-2026-11-30.json`): 16 `seed-demo-` members (no Auth accounts, `.example` emails, every push and email category off, roster entries), 6 themes, 18 events with Places venues and share links, 230 RSVPs, check-ins on 8 past events, 22 album photos, 15 comments, 24 chat messages, 16 theme entries (11 approved; 26 point awards with the check-ins on older seed events). Before the run, ten Pixabay covers were imported through the cover picker's search/import code (coverLibraryDynamic, listed in the manifest).

## Validation

- Dry run read back, then `--apply` exit 0, no errors in the log.
- Firestore read back: counts, venues (placeId), covers, theme windows (non-overlapping Monday to Sunday), participant/completed counts and point balances as expected.
- Share pages `https://letsdip.work/e/<id>` render the new events with their covers.
- Not run: the admin portal (needs a Google sign-in), unit tests for the pure helpers, repo checks (no product code changed). An ad hoc `tsc` on the script only reports module-resolution/config errors because `gcp/scripts` has no tsconfig.

## Decisions

- Events and themes are created as the owner's admin account (createdBy and audit entries name it), the same as using the portal.
- Demo members have no Auth accounts; their notification settings document is written before the member document so the welcome email trigger skips them at send time and nothing is sent to `.example` addresses.
- Past activity goes on existing past events instead of new backdated events; RSVP and photo createdAt are the run time (server timestamps), chat and comment times are plausible.
- New events keep pointsValue 0 (createEventV1 has no points field), so check-ins award points only on the older seed events that carry points; theme approvals award the rest.

## Handoff

Undo: `node --import tsx gcp/scripts/seed-demo-company.ts --project team05-dip --undo <manifest> --apply`. Cover library imports are shared and are not removed by undo. Helper unit tests are still open (seed-data.md rule 9).
