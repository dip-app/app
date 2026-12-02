# Work session

User: sandervonk
Date: 2026-12-02
Workstream: demo data: owner Active Events
Agent: claude
Status: completed

## Summary

Owner request: fill My Events > Active Events for the owner's account with upcoming demo events. The owner has one account in `team05-dip` (CMU Google account, admin of the demo company "Developer Team"); the personal Gmail address has no account (personal domains are refused). "Globex Industries" has no upcoming events and no owner membership. The demo company already had 17 upcoming seeded events, each with 4 to 15 going attendees, so no new events were created; the owner joined six existing ones in the next 15 days.

Events joined (America/New_York):

- Thu Dec 3, 5:30 PM: Winter Lights Stroll at Phipps (16/20 going after the join)
- Sat Dec 5, 9:30 AM: Volunteer Shift at the Food Bank (11/15)
- Tue Dec 8, 5:30 PM: After-Work Skate at PPG Place (13/25)
- Fri Dec 11, 6:00 PM: Arcade Night on Carson Street (16/20)
- Tue Dec 15, 6:00 PM: Make a Glass Ornament (9/10)
- Thu Dec 17, 5:00 PM: Holiday Market Meetup (11/30)

## Changes

- `gcp/scripts/seed-demo-company.ts`: opt-in `join` phase (`--only join --join-uid <uid> --join-events <ids>`), which RSVPs an existing company member as going through `setRsvp` (the setRsvpV1 code path) as that member. It writes the RSVP documents and the server-owned `attendeeCount` only, skips full, closed or already joined events, and records new RSVPs in the manifest so `--undo` deletes them and decrements the counts. The manifest directory is now created on save.
- `docs/ops/seed-data.md`: the seed-demo-company row mentions the join phase.
- `.gitignore`: `seed-manifests/` (the conventions page already says manifests are gitignored; they were not).

## Validation

- Dry run, then `--apply` against `team05-dip` (company `pNVpp3OusRvgfUV8hv5R`). A read-back shows each event's `attendeeCount` equal to its number of going RSVP documents, including the owner's.
- The first apply wrote the Phipps RSVP and then failed to save the manifest (missing `seed-manifests/` directory); the rerun reported it as existing, and it was added to the manifest by hand. That bug is fixed in this branch.
- No unit test change: the phase reuses `setRsvp`, which has unit and emulator coverage. No full suites run (targeted-tests rule).

## Decisions

- Reused existing seeded upcoming events instead of creating new ones; their attendee rows (real members plus `seed-demo-` members) already look full.
- Wrote through application code as the member, not raw document writes, so counts and RSVP fields match what the app produces.
- Triggers fired for the owner: `onRsvpChanged` (notification level documents) and `calendarInviteOnRsvp` (a calendar invite email only if email is enabled for the company).

## Handoff

- Manifest for undo: `seed-manifests/seed-demo-company-join-owner-20261202.json` in the agent worktree (not committed). Undo without it: leave each event in the app, or rebuild a manifest listing `companies/pNVpp3OusRvgfUV8hv5R/events/<eventId>/rsvps/<ownerUid>` for the six event ids above.
