# Seed and backfill script conventions

Scripts that write data (seeds, backfills, migrations) are operator tools. They never run in CI against a real project and never run as part of routine coding. This page is the contract every such script follows; existing scripts that predate a rule are listed at the end.

## Where they live and what they are

| Script | Purpose | Target |
| --- | --- | --- |
| `gcp/scripts/seed.mjs` (`npm run test:seed`) | Demo fixture `gcp/sample-data/v1.json` | **Emulators only**: refuses anything except project `demo-dip` and the local Auth and Firestore emulator hosts. |
| `scripts/seed-weekly-theme.mjs` | The "Fitness" weekly theme (a `Challenge`) per company | Real project through Application Default Credentials, or an emulator through `FIRESTORE_EMULATOR_HOST`. |
| `gcp/scripts/backfill-event-shares.mjs`, `backfill-roster.ts`, `backfill-rsvp-profile.mjs` | Backfills of server-owned data after a schema addition | Same as above. |
| `gcp/scripts/backfill-tag-stats.ts` | Tag stats backfill and repair (see below) | Emulator, or `--project` with owner approval. |
| `gcp/scripts/remove-unused-roster-fields.ts` | Deletes the retired `managerEmail` and `startDate` from profiles and roster entries ([roster-data-minimization.md](../design/roster-data-minimization.md)); counts only, last-update-time preconditions, idempotent, not undoable (export first) | Emulator, or `--project` dry run; `--apply --yes-owner-approved` with owner approval. |
| `gcp/scripts/seed-demo-company.ts` | Demo company content (synthetic `seed-demo-` members, upcoming events, weekly themes, RSVPs, check-ins, album photos, comments, chat, theme entries) through the application code of the callables; content in `gcp/scripts/demo-content/` | `--project` with ADC (Places and Pixabay needed); dry run by default, `--apply`, `--manifest`, `--undo`, `--backdate <manifest>` (moves the timestamps of past-event demo activity to plausible times; pure helpers in `gcp/scripts/seed-demo-helpers.ts`, unit-tested); opt-in `--only join --join-uid <uid> --join-events <ids>` RSVPs one existing member to listed upcoming events through the setRsvpV1 code path (owner demo walkthroughs; undone from the manifest). |
| `gcp/scripts/backfill-event-points.ts` | Dipbot points for upcoming events that award 0 and have no points source, through the same service as the trigger ([Event points](../contracts/callables.md#event-points)); writes only `pointsValue` and `pointsSource`; manifest and `--undo` restore values still unchanged since the run | `--project` and `--company` with ADC; dry run (rule values, no model call) by default, `--apply`, `--no-ai`, `--manifest`, `--undo`. |
| `gcp/scripts/migrate-interest-tags.ts` | One-off move of the global `tags` catalog to the ten broad interests (see below); remaps `users.interestTagIds`, event and weekly theme `tagIds` and saved Dipbot ideas, deletes dropped and merged tags, then reconciles `tagStats`; pure planning in `gcp/scripts/migrate-interest-tags-plan.ts`, unit-tested | Emulator, or `--project` dry run; `--apply --yes-owner-approved` with owner approval; `--manifest`, `--undo`. |
| `scripts/migrate-company-domains.mjs` | One-off company domain migration | Same as above. |

New operator scripts go in `gcp/scripts/` (backend data) or `scripts/` (cross-cutting), as ES modules (`.mjs`) that load `firebase-admin` through `createRequire(new URL("../functions/package.json", import.meta.url))` so they use the Functions workspace's dependency.

## Rules for every script that writes

1. **Dry run by default.** Without `--apply` the script reads, prints exactly what it would create, change or skip, and writes nothing. `--apply` is the only way to write. The first output line states `DRY-RUN` or `APPLY` and the target (`emulator <host>` or `LIVE project <id>`).
2. **Explicit target.** `--project <ID>` is required for anything that can reach a live project; the script prints it back. Credentials are Application Default Credentials (`gcloud auth application-default login`) or an emulator host variable. No key files, tokens or secrets in the repository, arguments, fixtures or logs.
3. **`seed-` prefix for seed documents.** Every document ID a seed script creates starts with `seed-` (for example `seed-fitness-20261109`), so seeded data is recognizable and removable and can never collide with a server-generated or user-generated ID. Demo members use `seed-` UIDs and emails under a reserved test domain. Backfills write real keys (for example `eventShares/{eventId}`) and are not seeds; they follow rules 1, 2 and 4 to 7 only.
4. **Deterministic IDs and idempotence.** The ID derives from the content (company, theme key, week), so a rerun finds the document instead of duplicating it. An existing document is never overwritten; a conflict (same ID, different content) is reported and skipped.
5. **Server-owned fields stay server-owned.** Scripts may write fields clients cannot (counts, balances, revisions) only when they mirror exactly what the callable would write (revision 1, `createdAt`/`updatedAt` server timestamps, `createdBy` a documented system value), and they reuse the same validation rules (for example the weekly window overlap rule). Prefer calling the domain code over re-implementing it.
6. **Manifest.** With `--apply`, the script writes (and prints) a manifest file next to the run: `seed-manifests/<script>-<UTC timestamp>.json` (gitignored; keep it with the session log or in the team drive). It lists the project, script name, git commit, arguments, and every document path created or skipped. The manifest is the input for undo.
7. **Undo.** Each seed script supports `--undo <manifest.json>` (dry run by default, `--apply` to delete). It deletes only documents listed in the manifest that still have a `seed-` ID and the recorded content hash or revision 1 (a document edited since is reported, not deleted). Backfills that cannot be undone safely say so in their header and must be preceded by a Firestore export:
   `gcloud firestore export gs://<backup-bucket>/pre-<script> --project <ID>`.
8. **Never touch real people's data.** Seeds do not create Auth users in a live project, do not write to real members' `users/{uid}` documents, and do not send notifications. Triggers still fire on writes: say in the header which triggers a seed will fire (for example RSVP triggers create notification levels) and prefer a window where that is harmless.
9. **Tests.** Pure helpers (ID derivation, window math, manifest building) have unit tests; the write path is exercised against the emulator in a script test or `npm run test:seed`-style target. Never point a test at a live project.

## Running one against production (checklist)

1. Run the dry run, read the output, and have a second person read it for anything involving real companies.
2. Export Firestore if the script is not a pure create-only seed.
3. Run with `--apply`; keep the manifest.
4. Smoke test the result in the app or portal; record the command, commit, manifest path and result in the session log.
5. To undo: `--undo <manifest> ` dry run, then `--undo <manifest> --apply`.

## Tag stats backfill

`gcp/scripts/backfill-tag-stats.ts` populates and repairs `companies/{c}/tagStats` from the `users` collection. It runs the same application code as the nightly `reconcileTagStats` function, so a backfill and a reconcile always agree. It writes only `tagStats` documents (no `users` writes, so no triggers fire) and every write has a last-update-time precondition.

- [ ] Dry run (default, writes nothing; prints tag, current and computed per company, then a summary):
  `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node --import tsx gcp/scripts/backfill-tag-stats.ts [--company <ID> ...]`
- [ ] Apply on an emulator (uses force, so recently written docs are corrected too):
  `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node --import tsx gcp/scripts/backfill-tag-stats.ts --apply`
- [ ] Production needs owner approval. It refuses to run without `FIRESTORE_EMULATOR_HOST` on localhost or an explicit `--project <ID>`, prints a banner naming the project, and with `--apply` exits 2 unless `--yes-owner-approved` is also given:
  `node --import tsx gcp/scripts/backfill-tag-stats.ts --project <ID>` (dry run), then add `--apply --yes-owner-approved` after the dry run is reviewed.
- [ ] Idempotent; a rerun is the recovery path. A write that loses a race with the trigger is reported as `skippedConcurrent`; the nightly reconcile (03:30 UTC) corrects it.

## Interest catalog migration

`gcp/scripts/migrate-interest-tags.ts` turns the global `tags` catalog into ten broad interests, in this order: Fitness, Outdoors, Exploring, Food & Drink, Crafting, Games, Music, Learning, Volunteering, Wellness. Narrow tags fold into a broad one (Cooking and Happy Hour into Food & Drink, Carpentry, Pottery and Creative into Crafting, Energetic and Water Sport into Fitness, Chill into Wellness, Trivia into Games); Hype, Bonding, Social, Fun, Team Bonding and Weekly Activity are dropped. A name it does not know is left alone and listed as UNKNOWN; it never deletes one.

- [ ] Dry run (default): prints the tag classification, the ten documents (kept, renamed or created; a missing one is created under its bundled id, such as `tag-wellness`), the deletions, and how many users, events, weekly themes and Dipbot caches change, with example document ids:
  `node --import tsx gcp/scripts/migrate-interest-tags.ts --project <ID>`
- [ ] Export Firestore, then apply: `node --import tsx gcp/scripts/migrate-interest-tags.ts --project <ID> --apply --yes-owner-approved`. The manifest (`seed-manifests/migrate-interest-tags-<UTC>.json`, or `--manifest <path>`) is written before the first change and holds every tag document and every changed list as it was.
- [ ] Lists are deduplicated (interests capped at 10). An event or weekly theme that loses all its tags gets the interest of its cover's theme; a member who only had dropped tags is left with none and picks again in the app. Events get `tagRemapId` in the same write, so the event-change triggers send no push or calendar update. Every write has a last-update-time precondition; a document changed during the run is skipped and reported, tag deletions then wait for a rerun (reruns are idempotent). It ends with the same tag stats reconcile as `backfill-tag-stats.ts`.
- [ ] Undo: `--undo <manifest>` (dry run), then `--undo <manifest> --apply --yes-owner-approved`. It recreates deleted tags under their ids, restores renamed ones, restores lists still exactly as the run left them, deletes the documents it created, and reconciles tag stats again.

## Known gaps against these rules

- `scripts/seed-weekly-theme.mjs` already has dry run by default, deterministic IDs (`weekly-fitness-<yyyymmdd>`) and never overwrites, but its IDs are not `seed-` prefixed, and it has no manifest or `--undo` yet. The two production weeks created on November 9 (`weekly-fitness-20261109`, `weekly-fitness-20261116`) are real data now: remove them through `updateChallengeV1`/the admin portal, not by script. Bring the script to rules 3, 6 and 7 before its next production run.
- The backfill scripts are create-only or merge-only and dry-run by default; they have no manifest. They are idempotent, so a rerun is the recovery path.
