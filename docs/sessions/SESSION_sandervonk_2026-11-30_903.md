# Work session

User: sandervonk
Date: 2026-11-30
Workstream: admin-sorting-leftovers
Agent: Claude
Status: completed

## Summary

Server-side sorting for the paged admin lists (Members, invited people, Audit log) and the #380 leftovers (compact
"Dipbot suggests" bar on phones, one primary on the Dipbot page, dangling separator dots).

## Changes

- Contracts (additive): `ListMembersRequest` and `ListRosterRequest` take optional `sortBy` (allow-list) and
  `sortDirection`; regenerated `gcp/functions/src/generated/models.ts` and `ui/Packages/DIPContracts/.../Models.swift`
  (generated only); contract tests in `contracts/tests/admin.test.mjs`; `docs/contracts/admin.md`.
- Backend: `gcp/functions/src/modules/admin/domain/listSort.ts` (sort cursor bound to field and direction, id
  tiebreaker, id-only fallback for values too long for the 256-character token), `application/sortedScan.ts` (shared
  bounded scan), `listMembers` (points sort admin only) and `listRoster`; `ListQuery.orderBy/after` in the port, the
  Firestore adapter and the test fake; `gcp/tests/unit/admin-list-sort.test.ts`.
- Indexes: `gcp/firestore.indexes.json` adds `users (companyId, pointsBalance asc)`, `users (companyId, displayName asc)`
  and `users (companyId, displayName desc)`. `users (companyId, pointsBalance desc)` already existed; the roster and
  audit sorts use single-field indexes.
- Admin portal: `MemberQuery.sort`, `RosterQuery.sort`, `listAudit(order)` (live and mock); Members and Audit sort
  headers and phone sort selects wired to the server; Dipbot suggestion bar two-row layout, "Use this idea" outline;
  kit `.facts` fact lines and `page-meta` dots; i18n keys en/es; docs `admin-components.md` and
  `polish-2026-11/admin-structure.md` (Follow-ups, November 30).

## Validation

- `node --import tsx --test` on admin-list-sort, admin-members, admin-audit-fixes, admin-avatars, admin-roster-import,
  admin-permissions, admin-portal-gaps: 107 pass. `tsc --noEmit` in `gcp/functions`: pass.
- `apps/admin`: `tsc --noEmit` pass; eslint on touched files pass; vitest on 10 files (adminTools, membersMerged,
  dipbotLayout.styles, attendanceOptimistic, OverviewRefresh, IdeasForYou, bugReports, kit, Skeleton,
  membersAuditChallenges.i18n): 118 pass.
- `npm run check:admin-i18n`, `npm run check:backend-i18n`: pass.
- Not run: `contracts/tests/admin.test.mjs` (the main checkout's node_modules has no `ajv-formats`; CI runs it); full
  suites under the targeted-tests rule; emulator rules tests (no rules change).
- Mock-mode captures at 1440, 768, 390, 320 px in en and es; DOM checks: suggestion bar 88 px (390 en), 93 px (320 es);
  phone sort select and Details buttons 44 px; no horizontal page scroll.

## Decisions

- Sort cursor carries the last (value, id); a value too long for the token falls back to the id and the server rereads
  that row (refused if it is gone or belongs to another company).
- Points order is refused for organizers (`INSUFFICIENT_ROLE`): the order would reveal balances they cannot read.
- Audit "oldest first" reads the oldest 100 entries rather than reversing the newest 100.
- Design review: two Sonnet rounds (FAIL then PASS); accepted and rejected items are in admin-structure.md.

## Handoff

- Owner: create the three `users` composite indexes before deploying the functions (index deploy may 409 here):
  `users (companyId ASC, displayName ASC)`, `users (companyId ASC, displayName DESC)`,
  `users (companyId ASC, pointsBalance ASC)`. Until they exist, sorted member lists fail with FAILED_PRECONDITION.
- Deploy order: indexes, then functions, then the admin portal. The portal always sends `sortBy` on Members and the
  roster, and the current functions reject unknown request keys, so a portal deployed first breaks those lists.
- Open: Goal card truncation at 1440 px on Dipbot step 2 (predates this change); the remaining A18 items.
