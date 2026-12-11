# Work session

User: sandervonk
Date: 2026-12-11
Workstream: teams
Status: completed

## Summary
Team-only events: anyone in the company can open one, but only its teams can join. Someone outside an event's teams who has its link can open it in the app (event, attendees, album) and on the share page, but cannot join it, invite to it, accept an invite to it or list coworkers for it. Builds on the share page team chip (session 008).

## Changes
- `organizer/domain/eventAudience.ts`: `storedAudience` and `memberInAudience`, the same audience test the feed rule applies. Organizers and admins always pass. A missing `audience` counts as `["all"]` and a malformed one matches nobody.
- `setRsvpV1` and invite acceptance (both run `applyRsvp`): a join from outside the teams fails with `permission-denied` / `EVENT_NOT_FOR_TEAM`. Cancelling an existing RSVP and exact replays still work. A `cancelled` with no RSVP row is refused too, so it never creates a row.
- `sendInviteV1`: the sender must be an organizer, on one of the teams or already going, and the recipient must be on one of the teams or an organizer. `listCoworkersV1` checks the sender the same way and lists only eligible coworkers (the directory read now selects `teamIds`).
- Firestore rules: the event get goes back to same-company plus `scheduled`/`completed` (organizers any status), with no audience check. Going RSVP rows, album photos and photo comments go back to their plain same-company rules. The member feed list stays audience-filtered. Removed the unused `audienceOk`, `eventDoc`, `hasOwnRsvp` and `eventVisible` helpers.
- Share page: unchanged from session 008; it shows team-only events with the team chip.
- i18n: `errors.eventNotForTeam` ("This event is only for some teams.") in the server error keys and the portal en/es catalogs. `setRsvpV1` and the invite callables now add `messageKey` to error details, like the rewards and submissions callables.
- Docs: data-ownership.md (team-only events), admin.md, callables.md, runbook section 10 (follow-up release order), CURRENT_STATE.md.
- iOS version: `MARKETING_VERSION` 0.1.24 in `ui/project.yml`.

## Validation
- `gcp/functions`: `tsc --noEmit` passes; `npm test` passes. New unit tests in participation, invites and organizer-event-teams.
- `npm run test:rules`: every Firestore test passes, including the updated `events-audience` cases (an outsider can get the event, its going RSVPs, album and comments; cannot list through an unfiltered or wrong-team feed; the 12-value cap holds). The 13 Storage tests fail in this container for environment reasons, as before this change.
- `check:backend-i18n`, `test:backend-i18n`, `check:admin-i18n`, `test:admin-i18n`, `test:docs` and `test:sessions` pass.
- Before release, on a Mac: `npm run test:rules` (231 pass, Storage included), `npm run test:participation:integration` (7 pass), `npm run test:invites:integration` (9 pass), `npm run test:unit` and `npm run test:swift` pass. DIPTests with the iOS join state (session 010): 375 run, 0 failures, 2 skipped.

## Decisions
- Owner decision: links must not force sign-in, so the share page shows team-only events with the team chip, and a direct open in the app works for anyone in the company. Only joining is closed.
- The app decides the disabled "Team only event" join state from the event's `teamIds`/`audience` and the member's `teamIds` and role; no contract change. An older app that still offers Join gets `permission-denied` with `details.reason` `EVENT_NOT_FOR_TEAM` and shows its generic join error.
- Error ordering: `EVENT_NOT_FOR_TEAM` comes after membership and event existence, and before closed or full.
- A member who is going keeps the event after its teams change. They can leave and invite team members, but can't rejoin once they leave.

## Handoff
Deploy in this order: functions (setRsvpV1, respondToInviteV1, sendInviteV1, listCoworkersV1), then Firestore rules, then admin Hosting (catalog key); runbook section 10. Then iOS 0.1.24 on TestFlight. iOS: show the join button disabled with "Team only event" copy for members outside the event's teams.
