# Work session

User: sandervonk
Date: 2026-11-30
Workstream: demo-seed-tests
Agent: Claude (Sonnet)
Status: completed

## Summary

Follow-up to the demo seed script (#384): unit tests for its pure helpers, and a `--backdate` mode that moved the demo activity on past events (created by the seed earlier today with today's timestamps) to plausible times. Demo company pNVpp3OusRvgfUV8hv5R in team05-dip only; owner approved writing demo data there. No deploys, rules or credential changes.

## Changes

- `gcp/scripts/seed-demo-helpers.ts` (new): pure helpers moved out of the script (nyInstant, requestId, pickMembers, Manifest type) plus new pure time rules (rsvpTime, checkInTime, photoTime, commentTime, chatTime, reviewTime), backdateTargets (selects manifest documents), undoSummary and undoOrder.
- `gcp/scripts/seed-demo-backdate.ts` (new): `--backdate <manifest>` write path. Dry run unless `--apply`. Updates only timestamp fields, only for paths listed in the manifest (checked before writing); no balances, counts or content change; idempotent.
- `gcp/scripts/seed-demo-company.ts`: imports the helpers, adds `--backdate`, uses undoSummary/undoOrder.
- `gcp/tests/unit/seed-demo-helpers.test.ts` (new): 8 tests.
- `docs/ops/seed-data.md`: script row mentions `--backdate`.

Backdated against team05-dip (133 documents, manifest `dip-app-backups/demo-seed-created-2026-11-30.json`): 69 RSVPs (createdAt 2 to 6 days before the event; checkedInAt within 9 minutes of the start for checked-in members), 22 album photos (during the event), 16 theme entries (submitted at the content's entry time, reviewed 1 to 6 hours later), 26 point ledger entries (dated with their check-in or review). Comments (15) and chat (8) already had plausible times and were left as is. Upcoming events' RSVPs and chat are untouched.

## Validation

- `node --import tsx --test gcp/tests/unit/seed-demo-helpers.test.ts`: 8 pass.
- Backdate dry run, then `--apply` (133 documents), then a second dry run reports 0 changes. Read back RSVP, check-in, ledger, photo, comment, chat and theme entry documents: times follow the event, pointsBalance and counts untouched.
- Not run: full suites (targeted tests only).

## Decisions

- Photo times fall in the event window after its first quarter, so they precede the existing comments (20 or more minutes after the end).
- Ledger entries take the time of the check-in or the approval; balances are not changed and nothing is re-awarded.

## Handoff

Limitation: seed-demo-elena-vasquez (joined 2026-11-16 in the content) has RSVPs on Trivia Night (Nov 19, fine) and Kayaking (Nov 12, before she joined); the RSVP sits an hour before the event, but her member createdAt is later. Fix by moving her `joined` date in the content if it matters. Manifest `created` has no `users`/`roster` timestamps moved.
