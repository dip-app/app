# Work session

User: sandervonk
Date: 2026-12-03
Workstream: ts-cleanup
Agent: Claude
Status: completed

## Summary

Dead-code cleanup of the TypeScript/JavaScript side (gcp/functions, apps/admin, scripts, gcp/scripts, gcp/tests). Findings came from knip (run with `npx knip@latest` and a temporary config outside the repo; nothing added to package.json) and `tsc --noUnusedLocals --noUnusedParameters`. No behavior, wire contract or stored-field changes; generated output untouched. Swift is out of scope (handled separately).

## Changes

- Unused exports: dropped the `export` keyword from about 450 symbols that are only used inside their own file (functions src and admin src), and trimmed unused re-exports from barrels: `modules/i18n/index.ts`, `modules/participation/index.ts` (`applyRsvp`), `modules/tags/index.ts`, admin `components/kit/index.ts`, `Ui.tsx` (`initials`), `ideaArt.ts` (`SPOT_BG`), `sharePage.ts` (App Store re-export), `signals.ts`, `requests.ts` (`invalid`).
- Fully dead code removed (functions): `Receipt`, `totalOf`, `mostCommon`, `themeIdeaById`/`BY_ID`, `IdeaRunResult`, `ModelDrafts`, `PointsAnswer`, `SuggestionProvider`, `ApnsCategory`, `RosterState` (requests.ts), `FIT_TEXT`, `CATEGORY_REASON`, `DARK_BG`, `ID_MAX`, `preferencesPath`, `categoryEnabled`, `QUESTION_KINDS`, plus unused imports (`SHARE_ORIGIN`, `ACCENT`, `Doc`, `AiSettings`, `CreateEventRequest`/`UpdateEventRequest`, `SUPPRESSION_THRESHOLD`, `invalid`, `InsightsActivityDay`, `DipbotIdea`).
- Fully dead code removed (admin): `SkeletonPageHeader`, `SUBMISSION_STATUS_LABEL`, `BUG_STATUS_LABEL`, `localInputToIso`, `isoToLocalInput`, `refreshAria`, `dateTimeFormat`, `formatList`, `DIPBOT_ICON`, `THEME_TIME_ZONE_LABEL`, `snap`, unused `creditsText` import.
- Scripts/tests: `lineOf` (tools/emailCompat), unused `DemoMember`, `primary`, `assert`, `FAKE_PLACES` imports/locals.
- Light refactor: `submissionPolicy.ts` derives the evidence slot list from `SUBMISSION_SLOTS` instead of a literal `[0..4]` (same values).

## Validation

- Node 24.12.0. `npm ci` (root and apps/admin).
- `npm run check`: pass (functions unit 1803 tests, 1797 pass, 6 todo, 0 fail).
- `npm run test:rules`: 204/204 pass. The host's `lsof` hung system-wide (firebase-tools calls it for port checks), so this run used a temporary no-op `lsof` shim on PATH from the scratch directory; nothing in the repo changed for it.
- apps/admin: `tsc --noEmit` clean, `vitest run` 817 passed / 2 skipped, `eslint src` clean.
- `tsc --noUnusedLocals --noUnusedParameters` clean for functions and admin except the kept items below.

## Decisions

- Kept (listed in the PR): `KNOWN_MODELS` (documentation-only list in aiConfig.ts); `ai-eval` runner `args` params and the `key` param of a test fake (uniform signatures); admin `considerations.ts` untouched because a unit test requires it to stay byte-identical to the server copy; `pluralOptionsOf`/`argumentsOf` stay exported (used by scripts/admin-i18n); `RETIRED_IMPORT_FIELDS`/`EMAIL_SWITCHES` stay exported (eslint flags value-only-as-type otherwise); email barrel (`emailChannel`, `routerEmailChannel`) kept as the documented router integration path; `eslint-config-next` and admin `sharp` devDependencies kept (used via FlatCompat and scripts/covers); unlisted root deps resolved through functions' node_modules left as is.
- No dependency changes, so package.json and lock files are untouched.

## Handoff

Nothing pending. Re-run knip with a config that includes apps/admin alongside scripts if a future cleanup goes further: scripts import admin source directly.
