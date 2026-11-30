# Work session

User: sandervonk
Date: 2026-11-30
Workstream: dipbot-event-points
Agent: Claude
Status: completed

## Summary

Event points owned by Dipbot, with an organizer override. New events no longer start at 0: createEventV1 stores a deterministic rule value (source `fallback`), a new `assignEventPointsOnWrite` trigger asks a small gpt-6-luna step through aiConfig and stores its answer (source `dipbot`), and updateEventV1 accepts an optional `pointsValue` override (source `admin`) or `null` to hand points back to Dipbot. Points lock once the event starts (`POINTS_LOCKED`), so check-in awards always match the event. Dipbot drafts carry `suggestedPoints`, which createEventV1 stores as Dipbot points. The admin event editor shows the points and who set them, with Change, Keep and Let Dipbot decide. A dry-run-by-default backfill script covers the demo company's existing events.

## Changes

- contracts/v1/models.schema.json (+ generated TS and Swift): additive optional `Event.pointsSource`, `CreateEventRequest.suggestedPoints`, `UpdateEventRequest.pointsValue` (integer 0..200 or null), `GeneratedEventDraft.suggestedPoints`.
- gcp/functions/src/modules/organizer: `domain/eventPoints.ts` (scale, rule, AI guard, local clock, lock), create/update points handling in `application/organizerCommands.ts`, parser changes in `domain/eventDraft.ts` (receipt hash covers suggestedPoints only when present), store reads/writes points and tag names, `POINTS_LOCKED` reason.
- gcp/functions/src/modules/ai: `eventPoints` step in aiConfig/settings/openaiLlm/ports (AI_MODEL_EVENT_POINTS default gpt-6-luna, AI_EVENT_POINTS_ENABLED), `domain/eventPoints.ts` (prompt, schema, input), `application/eventPoints.ts` (service: eligibility, budget reservation on aiUsage without credits, guarded transaction write), `transport/pointsTrigger.ts` (trigger and production wiring), drafts prompt/schema/parse add points, DemoLlm answers the points step; exported from `src/index.ts`.
- gcp/functions/src/modules/i18n/domain/errorMessages.ts and the admin errors catalogs: `errors.pointsLocked`.
- gcp/scripts/backfill-event-points.ts: dry run by default, `--apply`, `--no-ai`, manifest, `--undo`.
- gcp/tests/unit/event-points.test.ts (new), ai-domain.test.ts (contract keys); gcp/tests/ai-eval/dipbot: `points` feature, `pointsCases.ts`, README.
- apps/admin: `components/EventPoints.tsx` and `styles/_points.scss` (new), EventForm wiring (edit only; drafts pass suggestedPoints on create), api mock and firebase adapter, contract types, ideas mock, en/es strings, `lib/__tests__/eventPoints.test.ts`, api.test.ts.
- docs: contracts/callables.md "Event points", ops/ai-events.md, ops/seed-data.md, design/polish-2026-11/dipbot.md (eval results).

## Validation

- `npx tsc --noEmit` in gcp/functions and apps/admin; eslint on the touched admin files: clean.
- gcp unit (node --test): event-points, organizer-events, ai-*, admin-events, i18n-audit-errors, suggestions-application, covers: 580 pass, 0 fail.
- Admin vitest: eventPoints.test.ts, api.test.ts, formDrafts.test.tsx, ideas.test.ts: pass.
- `npm run check:admin-i18n`, `npm run check:backend-i18n`, `npm run check:generated`, `npm run test:docs`: OK. `swift test --package-path ui/Packages/DIPContracts`: pass.
- `npm run eval:dipbot -- --features points,drafts` offline: harness runs. Live (keys pulled to the git-ignored cache, deleted after): points on gpt-6-luna, 14 cases x 2 repeats, 28/28 in range, $0.0031; drafts with points, 6 cases on gpt-4o-mini and gpt-6-luna, all valid, $0.0066.
- Backfill script against the Firestore emulator (demo-dip): dry run, apply `--no-ai`, rerun (no change), undo: as expected.
- `npm run test:contracts`: could not run here; the shared node_modules lacks `ajv-formats` (environment, unrelated to this change).
- Design review: three fresh Sonnet rounds (FAIL, PASS with one P2, PASS). Screenshots and captions in the session scratchpad `showcase/points/`.
- Not run: test:rules (no rule changes), emulator integration suites, iOS build (no iOS change).

## Decisions

- Lock points once the event has started instead of "lock once anyone was awarded": awards are only possible from the start (recordAttendanceV1), so the time check is race-free without relying on query locks, and every attendee earns the same amount.
- The rule value is written in the create transaction and the AI refines it in a trigger, so create stays fast, an event is never 0 by accident, and the seed script and every create path get points.
- Points changes are silent: no change log entry, push, email or calendar update (the trackers ignore the field).
- Automatic points spend no Dipbot credits (no admin asked) but count toward the company's dollar caps; over the cap the rule value stays.
- The AI answer is kept within 10 points of the rule (the eval showed gpt-4o-mini inflating short lunches; gpt-6-luna stayed within 10).
- Dipbot-owned points follow edits to times, price, setting or tags; an override is never replaced.
- Design review changes: a pill for every source label, a way back out of an override ("Keep N points"), the pending hand-back state without the dangling hint, shorter locked copy, an accessible name "Change points", matching control heights. Rejected: "Let Dipbot decide" on rule-set points (the AI is off or over budget then; Change stays), filling the right column gap (pattern of the form grid).

## Handoff

- After merge and deploy (functions: `assignEventPointsOnWrite` is new and binds OPENAI_API_KEY; `createEventV1`, `updateEventV1`, `generateEventDraftsV1` changed; admin hosting), run the backfill for the demo company: `node --env-file=.secrets-cache/out/functions.env --import tsx gcp/scripts/backfill-event-points.ts --project <ID> --company pNVpp3OusRvgfUV8hv5R` (dry run), then add `--apply` and keep the manifest.
- Admin event list does not show points (the list pages are being reworked by another branch); iOS reads `pointsValue` unchanged and needs no update.
