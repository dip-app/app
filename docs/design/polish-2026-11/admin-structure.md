# Admin portal: structure and content audit (November 2026 polish)

Owner: admin structure and content (page layouts, information architecture, kit structure and API, density, dynamic
content). The admin interaction and motion owner has hover/pressed/focus styling, motion, toasts, caching hooks in
`src/lib` and keyboard shortcuts; items for them are listed under "Handoffs" at the end.

Bar: the polish program quality bar (`docs/design/quality-bar.md`, added by the program lead). Review protocol: [design-review.md](../design-review.md).

## How the audit was done

- Mock mode (`next dev`, webpack), admin persona, Chrome headless through playwright-core, reduced motion,
  `America/New_York`. Full-page captures (the viewport grows to the height of `<main>`, which is the scroller).
- 21 screens at 1440, 1024, 768 and 390 px in English, plus 1440 and 390 px in Spanish: 126 captures. Screens:
  login, overview, events (upcoming, past), event new, event edit, attendees, album, members, member detail, roster,
  import, weekly themes, new theme, challenges, review, bug reports, audit log, Dipbot (step 1 and results), your
  settings.
- Three Sonnet sweeps read every capture (1440 en; 1024 and 768 en; 390 en and both Spanish sets) and returned
  measured findings; the author checked the P1s on the captures. No page scrolled the window horizontally at any
  width (only table regions scroll inside themselves).
- Captures stay in the session scratch directory (not committed); a few before and after images for the shipped fixes
  are in [img/](img/). File names below are `<screen>-<width>-<locale>.png`.

## Summary

The portal is clean and consistent in its small parts (buttons, chips, error alerts, skeletons) but the page level is
uneven, and it reads as static:

1. **Nothing says what changed.** Only Overview has a freshness label. No list shows relative time ("2 h ago"), no
   number has a delta, there is no activity feed, and Overview answers "last 30 days" when admins ask "this week"
   (usability study I10).
2. **Tables are display-only.** No sortable column anywhere, no remembered sort, the Events list has no search, and
   at 1024 px the Events table squeezes "When" to 38 px so one date runs 8 lines (P1).
3. **Detail pages do not name their object.** "Member", "Attendees", "Event album", "Edit event": the H1 is generic and
   the name sits in a card or muted text. Back navigation is a full outlined button drawn three ways ("All events",
   "All members", "Roster").
4. **Primary actions multiply.** Challenges shows five purple "Review submissions"; Roster up to five purple actions
   (header, banner, per-row). The kit rule is one primary per view.
5. **Mock data hides problems.** Four events (two upcoming), nine audit entries, every theme with exactly 13 pending,
   every attendee "Not checked in", one photo reused for every screenshot. Lists never get long enough to need sort,
   sticky headers or day grouping, and counts contradict each other (Overview 26 pending vs Challenges 13 per row).

## Findings, ranked

Severity: P1 broken or unusable, P2 clearly wrong or inconsistent, P3 polish. Effort: S (under 2 h), M (half a day),
L (a day or more). "Wave" is where the fix ships (see the plan below); "later" means proposed but not in this round.

### P1

| # | Finding | Evidence | Proposed change | Effort | Wave |
| --- | --- | --- | --- | --- | --- |
| S1 | Events table at 1024 px: "When" is 38 px wide and wraps to 8 lines (rows about 190 px); actions are cut at the table edge. Same squeeze on Challenges (Dates 3 lines, Review button off-screen at 768), Themes (Week 4 lines), Roster (Added 3 lines), Audit (Target and Details off-screen at 768). | events-1024-en, challenges-768-en, themes-1024-en, roster-1024-en, audit-768-en | Tables keep a readable minimum width and scroll inside their region instead of squeezing; date and time cells never wrap inside a value; the region shows an edge shadow while more columns are off-screen. Drop the "Price" and "Status" columns on Events in favor of a combined "Going" cell with the state (full, canceled) so the row needs fewer columns. | M | 1 |
| S2 | Bug reports at 768 px and below: the detail pane stacks under a 14-row list (about 1,800 px down); choosing a report shows nothing near the tap. | bug-reports-768-en, bug-reports-390-es | Below the two-pane breakpoint the list is the page and choosing a report shows the detail in place of the list with a "Back to reports" link (same URL state, `?id=`). | M | 3 |
| S3 | Challenges: five purple "Review submissions" buttons; every theme shows "13 pending", including past weeks, so the page and Overview contradict each other. | challenges-1440-en, overview-1440-en | One primary at most: the row with the most pending gets nothing special; every row action is outline, the current week stays first. Mock: submissions per theme vary (current week the most, one past week at 0). | S | 1 |

### P2: information architecture and page structure

| # | Finding | Evidence | Proposed change | Effort | Wave |
| --- | --- | --- | --- | --- | --- |
| S4 | Detail pages use a generic H1 ("Member", "Attendees", "Event album", "Edit event", "Review submissions"); the object's name is in a card or muted text, so the tab title and screen readers have no context. | member-detail-1440-en, event-attendees-1440-en, event-album-1440-en, event-edit-1440-en | `PageHeader` gets `back` (a small "‹ Events" link above the title) and `meta` (a line of facts under it). The H1 is the object: "Puppy Yoga", "Pat Member", "Fitness, Nov 23 to 29". The section is the eyebrow link. | M | 1 |
| S5 | Back navigation is a full outlined button in three spellings ("All events", "All members", "All themes", "Roster" on Import). | the same captures, import-1440-en | Replaced by the `back` link of S4 everywhere. | S | 1 |
| S6 | Roster: purple "Add person" in the header, purple "Add existing members" in the banner, purple "Send invite email" or "Invite again" in rows (up to five). Rows with actions are 4 px shorter than rows without. | roster-1440-en | Header keeps the one primary. The banner's button and every row action are outline. Rows share one height (actions are `sm` and centered). | S | 1 |
| S7 | Overview answers "last 30 days"; there is no "this week", no delta, no activity, and Needs attention leaves bug reports out (the largest queue, badge 10) while repeating the sidebar as "Shortcuts". | overview-1440-en, usability study I10 | A "Last 7 days" band from data the page can read without a backend change: RSVPs and photos (days -7..-1 against -14..-8 from `activity`, absolute change, a 14-day spark), events in the next 7 days with how many are going (`listEvents`), and this week's challenge (day N of 7, completed of joined). Needs attention, largest first: pending reviews per theme, new bug reports (admins, the badge's counts), invited not joined. Shortcuts go; the theme card's button becomes outline. "Recent activity" (admins): the latest audit entries with relative times, linking to the Audit log. | L | 2 |
| S8 | Overview on phones: Needs attention starts at y≈1060, below eight stat tiles. | overview-390-es | On phones the This week band and Needs attention come before the 30-day tiles. | S | 2 |
| S9 | Members and Roster list the same people; Challenges and Weekly themes list the same weeks; the nav item "Review submissions" opens a page titled "Challenges". | members, roster, themes, challenges at 1440 | Later (needs an IA decision with the owner): merge Roster into Members as an "Invitations" view, and Challenges into Weekly themes with a Pending column. This round renames the nav item to "Challenges". | S (label) / L (merge) | 1 (label); merge done November 27 (owner decisions): Roster is the Invited and Revoked views of Members, Weekly themes and Challenges are one Challenges page (Schedule, Review), old URLs redirect |
| S10 | Edit and New event are 2,260 to 3,900 px tall with Save only at the bottom. | event-edit-1440-en, event-new-390-es | A sticky form footer (Save / Cancel and the draft status line) on the event and theme forms. | M | 3 |
| S11 | Member detail: the only purple button is "Adjust or reset" points; the right rail is prose around destructive buttons; no activity for the person. | member-detail-1440-en | Name in the H1 (S4), role chip and joined date in `meta`; "Adjust or reset" becomes outline; points card shows the balance with the label above. A per-person activity list is later (needs an audit query by target). | S | 3 |

### P2: density and tables

| # | Finding | Evidence | Proposed change | Effort | Wave |
| --- | --- | --- | --- | --- | --- |
| S12 | No sortable column anywhere; nothing remembers a sort. | every list | Kit `SortHeader` (a `th` with `aria-sort` and a button) and `useTableSort` (sort in the URL, the last choice remembered per list in this browser). Sorting is client side, so it is offered only where the whole list is loaded: Events, Themes, Challenges, Attendees, Audit log (latest 100). Members and Roster are paged on the server and stay in server order until the list callables take an order (a backend change, not made here). | M | 1 |
| S13 | Events list has no search and no context besides tab counts; four events in the mock. | events-1440-en | Search box (title, venue, description; `/` to focus) and sortable When, Event, Going. Mock showcase adds a dozen events across past and future with varied fill, prices and one full, so the list is long enough to judge. | M | 1 |
| S14 | Audit log: absolute time only; "Target" repeats "What happened" on several rows; actor wraps "(Organizer)" to a second line; only 9 entries. | audit-1440-en | Relative time with the absolute time as a tooltip; role under the name in muted type; the Target column shows the summary only when it adds something. Mock: about 40 entries over two weeks from several people. Sortable When and Who. | M | 1 |
| S15 | "Load more" touches its count ("Load moreShowing 25 of 30") and the count repeats the line above the table. | members-1440-en, roster-1440-en | The footer row has a gap; the count stays only above the table. | S | 1 |
| S16 | Members tabs have no counts while Roster's do. | members-1440-en | Later: the members page callable returns one total for the current filter only; counts per status need a server change. | – | later |
| S17 | Bug reports rows are about 130 px tall (two chip rows around the text); category and status chips look identical; triage controls are 800 px down the detail. | bug-reports-1440-en | Rows: one meta line (name, relative time, category) and the text clamped to two lines; status as the dot chip only when not "New"; screenshot and note as small icons. Triage (status, assignee) moves to the top of the detail. | M | 3 |
| S18 | Attendees: H1 does not name the event; 16 identical "Remove" outlined in red and disabled "Check in" buttons. | event-attendees-1440-en | S4 header. Row actions: "Check in" only when check-in is open, "Remove" as a quiet outline (red on hover, like other tables). Later: bulk check-in (needs a batch command). | S | 1 |
| S19 | **P1 (raised in review).** Members cards on phones are about 290 px with five label rows (about 7,000 px for 25 people); Roster is the same. | members-390-es | Shared phone row pattern for person tables: role and the exception status join the name line; teams and location share one muted line. | M | 1 |

### P2: Spanish and phone

| # | Finding | Evidence | Proposed change | Effort | Wave |
| --- | --- | --- | --- | --- | --- |
| S20 | Tab bars clip the last tab with no cue ("Desactivad…", "Resuelt…"). | roster-390-es, bug-reports-390-es | Tab rows scroll with an edge fade while more tabs are hidden. | S | 1 |
| S21 | Phone card label column (96 px) wraps "Lugar de trabajo" to two lines. | members-390-es | Moot for person tables after S19; other card tables keep the 96 px column (no change). | – | – |
| S22 | Search placeholders end in "(press / to focus)", truncated in Spanish and meaningless on touch. | members-390-es, roster-390-es, audit-390-es | The hint leaves the placeholder; the `/` shortcut is shown by the interaction owner's shortcut help (handoff). | S | 1 |

### P3

| # | Finding | Evidence | Proposed change | Effort | Wave |
| --- | --- | --- | --- | --- | --- |
| S23 | Settings: section titles (22 px) are larger than the page title; sections are a single long column of panels. | account-1440-en, account-768-en | Two-column settings layout on wide screens (section title and description on the left, controls on the right), titles at the panel size. | M | 3 |
| S24 | Album: one image repeated; 4/4/1 orphan rows at 768 and 1024. | event-album-1024-en | Later (mock photos only). | – | later |
| S25 | Import: steps look like buttons; "How it works" is 440 px of bullets on phones. | import-390-en | Later. | – | later |
| S26 | Overview Interests takes 40% of the phone page. | overview-390-es | Phones show the top 6 with "Show all". | S | 2 |
| S27 | Event form calendar help says "Click" and names Page Up/Down on touch. | event-edit-390-es | Handoff (interaction owner: keyboard hints). | – | handoff |

## Review of this audit

An independent Opus reviewer read the draft, the captures and the code before anything was built. Accepted:

- Members (and Roster) phone cards are P1, not P2 (S19): about 7,000 px for 25 people. The fix is a shared phone row
  pattern (name with role and status on one line, the rest on a second), which also makes S21 moot.
- Keep Price on Events; drop only Status (it repeats the tab) and fold Full and Canceled into the Going cell (S1).
- Audit sorting is by When only; Who would sort a truncated window of 100 and look complete (S12, S14).
- The identical "13 pending" mock is the P1 in S3; five primaries is P2.
- Rename the nav item "Review submissions" to "Challenges" instead of renaming the page (S9).
- Repeated status chips are noise: Members, Roster and Attendees mark exceptions only (Invited, Deactivated, Revoked,
  Checked in); a column that says "Active" 24 times says nothing. Text is kept, never color alone.
- The Overview band is "Last 7 days", compares days -7..-1 with -14..-8 (today is partial), shows absolute changes
  (no percentages on small numbers), and never builds a delta from a section the server marked unavailable. Spec in S7.
- One primary per view written out: Overview's theme card button becomes outline; Attendees keeps "Add attendee".
- New kit pieces go into `admin-components.md` in the same PR.
- `RelativeTime` uses `Intl.RelativeTimeFormat` inside `<time dateTime>` with the absolute time as its accessible
  name and tooltip.

Not accepted: "Bug reports detail does not stay in view at 1440" is a capture artifact. The pane is sticky inside the
scroller at 1001 px and up (`.bug-detail.review-detail`); the full-page capture grows the viewport to the page height,
so nothing can stick. Checked in a 900 px tall viewport.

Wave split: the reviewer asked to split wave 1. Kit, mock and list pages ship together (the kit cannot be judged
without pages using it), detail pages and forms move to wave 3, and Overview stays wave 2.

## Plan

Kit first, then pages. Each wave: before/after captures, fresh Opus reviewers until PASS (max 3 rounds), targeted
vitest/tsc/eslint and `npm run check:admin-i18n`, one PR.

1. **Wave 1, kit and lists.** `PageHeader` `back`/`meta`; `SortHeader` + `useTableSort`; `RelativeTime`; table
   region edge shadow and no-squeeze column rules; tab row scroll; list footer gap. Pages: Events (search, sort,
   fewer columns), Challenges (title, actions), Roster (actions), Audit (relative time, sort, columns), Attendees and
   Album and Member detail and Edit event and Review (headers). Mock: more events, varied pending, longer audit.
2. **Wave 2, Overview.** This week band with week-over-week deltas, Needs attention with bug reports, Recent activity,
   phone order, interests cap.
3. **Wave 3, detail and forms.** Bug reports rows and phone master/detail, sticky form footer, member detail,
   settings layout, phone member cards.

## Data and contracts

No backend contract changes in this round. Everything new is computed from data the portal already reads:
`activity` (30 daily points) for week-over-week, `listAudit` for the activity feed, `listBugReports` counts (already
fetched for the nav badge), `listEvents` for this week's events. Server-side sort and per-status member counts are
listed as later because they would change callables.

## Handoffs to the interaction and motion owner

- The `/` search shortcut hint leaves the search placeholders (S22); please surface it in the shortcut help.
- Review's keyboard legend and On/Off card take about 170 px on touch devices; hide on `(pointer: coarse)` or move
  into a help popover.
- Calendar help text in the event form names keys and "Click" on touch (S27).
- Sorting changes and filter changes should keep focus on the control that changed them (they do today; please keep
  it when adding transitions).

## Shipped: waves 1 and 2

One PR (kit, lists, detail headers, Overview, mock). Before and after:

| | Before | After |
| --- | --- | --- |
| Overview, 1440 | [overview-before.jpg](img/overview-before.jpg) | [overview-after.jpg](img/overview-after.jpg) |
| Events, 1024 | [events-1024-before.jpg](img/events-1024-before.jpg) | [events-1024-after.jpg](img/events-1024-after.jpg) |
| Members, 390, Spanish | [members-390-es-before.jpg](img/members-390-es-before.jpg) | [members-390-es-after.jpg](img/members-390-es-after.jpg) |
| Attendees, 1440 | | [attendees-after.jpg](img/attendees-after.jpg) |

Done: S1 (mid-width columns move into the row's sub line; actions pinned), S3, S4, S5, S6, S7, S8 (DOM order puts
Last 7 days and Needs attention first), S9 (nav label), S12, S13, S14, S15, S18, S19, S20, S21, S22. Design review: three
fresh Opus rounds; round 3's remaining P2s on mid-width tables were fixed and re-checked by the author; the rest is
listed under Open.

Open after this PR: S2, S10, S11, S17, S23 (wave 3); S16 and server-side sort (backend); S9 merges (decision);
S24 to S26; phone card patterns on Challenges, Themes and Attendees still use the label grid; Members and Review tabs
have no counts; the People card's "Total members" excludes invited people while the list above shows them.

## Shipped: wave 3

Second PR, stacked on the first: S2 and S17 (bug reports rows, triage after the text, a chosen report replaces the list
below 1001 px), S10 (sticky Save bar on the event and theme forms), S23 (settings two-column layout from 1200 px), S11
in part (member card heading). Two fresh Opus review rounds; the last P2 was fixed and checked by the author.

## Sweep audit, November 27 (after the Members and Challenges merges)

Leftovers from #376 plus a fresh pass over the pages the earlier waves touched least: Overview, Events and the event
editor, Your settings, the Dipbot surfaces (Event ideas, the email deep link), Import and the Audit log. Mock mode,
viewport captures (not full page) at 1440, 768, 390 and 320 px in English and Spanish, plus loading (`?loading=1`),
offline (`?fail=offline`), empty and no-match states at 1440 and 390. A fresh Sonnet auditor read every capture; the
author measured the phone list positions in the DOM ("first row" = top of the first list row at 390 px, viewport 844).

### Findings, ranked

| # | Rank | Finding | Evidence | Status |
| --- | --- | --- | --- | --- |
| A1 | P1 | Phone list pages start the list far down: Members 638 px (title, 2-line subtitle, a row of three buttons, banner, tabs, search, three selects), Events 400, Audit 389, Bug reports 368, Challenges 350. | members-390-en, events-390-en, audit-390-en | Fixed: kit `FilterBar` and `PageHeader` `dense`/`more` (below). Members 364, Events 257, Audit 224, Bug reports 266, Challenges 261 (Review 232). |
| A2 | P2 | Bug reports put "Clear filters" on a row of its own (a link under the filters), unlike Members. | bugs-filtered-390-en | Fixed: `FilterBar` places it as the last cell everywhere. |
| A3 | P2 | Invited and Revoked phone cards differ: a revoked card (or an invited card with history) grows a labeled "Status" row. | members-revoked-390-en | Fixed: the chip and its history lines sit on the card's sub line for every invite card. |
| A4 | P2 | Challenges Schedule and Review name the same fields differently: Week vs Dates, Participation vs Joined (es: Participación vs Participantes), and the values read "128" vs "128 joined · 41 completed". | challenges-review-1440-en | Fixed: Week / Semana and Participation / Participación in both, with the same value text. |
| A5 | P2 | Skeletons don't match the loaded pages, so content jumps: Overview's skeleton is the old order (eight tiles first); Events has no search row (48 px jump) and labeled cards on phones (about 360 px per card against 190); Audit has the old column names and order and labeled phone rows. | overview-loading-1440-en, events-loading-1440/390-en, audit-loading-1440/390-en | Fixed: skeletons built from the loaded structure (Last 7 days, Needs attention and Coming up, the 30-day tiles, then the rest; the filter bar ghost; compact phone cards; the real column labels). Skeleton test asserts the new order. |
| A6 | P2 | Overview at 320: the Last 7 days sparks overflow their tiles and clip "−9 vs the 7 days before". | overview-320-en | Fixed: the spark scales down inside the tile. |
| A7 | P2 | Your settings: the Dipbot credits line arrives after the panels and pushes them down 28 px. | account-1440-en | Fixed: the row is held with a placeholder while credits load. |
| A8 | P2 | Audit no-match has no next step (Events offers Clear search). | audit-nomatch-390-en | Fixed: Clear filters / Clear search in the empty state and in the filter row. |
| A9 | P2 | Events at 768: the mid-width sub line "venue · price" truncates the price ("Clay Studio · $3…"). | events-768-es | Fixed: price first ("$35.00 · Clay Studio"). |
| A10 | P2 | The email deep link's expired state says "Open Event ideas" (the nav says Dipbot) under a subtitle "Opening the idea from your email." | ideas-suggested-1440-en | Fixed: "Open Dipbot", body names Dipbot, subtitle "An event idea from your weekly email." |
| A11 | P2 | Phone cards waste space: Events has about 20 px of blank above its buttons; Audit has 20 px between the action and its target. | events-390-en, audit-390-en | Fixed: compact card rhythm (lead cells 4 px apart; actions follow the facts). |
| A12 | P2 | Dipbot on phones: the wizard starts below the fold under the "Ideas for you" carousel and a second Dipbot header; "Refresh ideas" sits alone on its own row. | ideas-390-en | Fixed November 28: Ideas for you stays first, compact on phones; the page no longer scrolls itself (see Follow-ups). |
| A13 | P2 | Three step indicators (Import's boxed steps, the Dipbot stepper, plain tabs); the Spanish Dipbot stepper is cramped at 1440 (9 px gap before step 5). | import-1440-en, ideas-1440-es | Fixed November 28: kit `Stepper` for Import and Dipbot. |
| A14 | P2 | Content right edges differ at 1440 (lists 1375, settings 1362, forms 1322). | event-new-1440-en, account-1440-en | Rejected: forms keep a readable max width on purpose (1040 px); settings use the two-column layout. |
| A15 | P2 | Back links ("‹ Events") look 16 px tall on phones. | event-new-390-en | Rejected: the hit area is already 44 px (padding with a negative margin, `structure.scss`). |
| A16 | P2 | The offline alert's Try again is indented under the text on phones. | overview-offline-390-en | Rejected: the documented alert layout (the action lines up with the text, at 44 px). |
| A17 | P2 | Dipbot option names truncate at 768 ("Food & …") and Spanish blurbs at 1440. | ideas-768-en, ideas-1440-es | Names fixed November 28 (narrow cards give the name the first row); blurbs truncate by design with the full text in their title. |
| A18 | P3 | Orphan separator dots at line ends ("7:00 PM ·", "The Pub on Penn ·"); Import's "How it works" taller than the step card; Account's raw time zone ("America/Los_Angeles"); Events table "Price"/"Going" headers align differently from their values; the event editor's save-error summary repeats the field messages. | event-edit-390-en, import-1440-en, account-1440-es, events-1440-en | Fixed (dots November 30 follow-ups; the rest "Follow-ups, November 30 (2)"). |

### Phone density pattern (A1)

- `Shell dense` on Members, Events, Bug reports, Audit log and Challenges: one header row on phones (the title and the
  actions); the subtitle stays on wider screens. Too tight (320 px, Spanish), the actions wrap to the next row on the
  right; the title never breaks inside a word, and the row is always 44 px tall so an action that arrives with the data
  doesn't move the page.
- `Shell more`: Export CSV and Import people fold behind one "More actions" button beside Add person.
- `FilterBar`: the search and a "Filters" button with the count of filters set; the fields open below it two per row
  with Clear filters last. Events folds its phone sort select behind "Sort" the same way.
- Members' banner keeps its headline and "Add them to the list" on one row.

## Follow-ups, November 28: two decisions and the #377 review leftovers

The owner asked for two decisions "if the evidence is there": the Dipbot page order on phones (A12) and which list-page
subtitles phones keep (hidden by #377). Evidence first: mock-mode viewport captures at 1440, 768, 390 and 320 px in
English and Spanish (Dipbot step 1, step 3 and results; Import; Bug reports; Audit log; Members; Events; Challenges),
DOM positions measured at scroll 0, and an independent Opus reviewer who read the before captures, the measurements and
the code and made both calls before anything was built.

### Decision 1: Dipbot on phones keeps Ideas for you first, compact (A12)

What each part is for:

- **Ideas for you** is the fast path: "Use this idea" opens the event editor prefilled in one tap and costs nothing;
  "Customize with Dipbot" prefills the wizard and jumps to its last step.
- **The wizard** is the specific path: five steps, then drafts that cost credits.

Evidence (before, 390 px English unless noted; viewport 844 px):

| Measure | Before | After |
| --- | --- | --- |
| Ideas for you section height | 427 px (one card 301 px, 124 px of it image) | 252 px (card 152 px; 320 px and Spanish 277, card 177) |
| Wizard stepper top | 638 (320 px: 729; 390 es: 658) | 443 (320 px: 490; 390 es: 467) |
| First step heading top | 859, below the fold (320 px: 950) | 690, in the first screen (320 px: 737; 390 es: 714) |
| Page scrolled by itself on load | 96 px (320 px: 184; 320 es: 207) | 0 |
| 768 px | Ideas 245 px, stepper 436 | unchanged |

- The captures open mid-page: the page scrolled itself on load (the suggested interest card and the stepper were scrolled
  into view), hiding the title and the credit balance.
- One idea card filled most of the screen and "Refresh ideas" sat alone on a third header row.
- Results: the idea card still took about 300 px above the drafts the admin just paid for.

Options weighed:

- **Wizard first** (rejected): puts the paid path ahead of the free one, buries the one-tap path under a 1,600 px form,
  and orders the phone page differently from 768 px and desktop.
- **Ideas collapsed by default on phones** (rejected): hides the cheapest path; admins can already collapse it and the
  choice is remembered.
- **Ideas first, compact** (chosen): both paths in the first screen, the same order at every width.

What shipped (below 480 px section width): a 64 px square thumbnail beside the text, the title and the why line on up to
two lines each, one chip row (day and fit; duration and cost are in the editor), then "Use this idea" and a short
"Customize" on one row under both; cards 86% wide so the next one peeks in. The header is two rows: the title with the collapse toggle, then "Updated
yesterday" with Refresh ideas on the right. The page opens at the top; the suggested card scrolls into view only after
the admin acts in the wizard. 768 px and up are unchanged.

### Decision 2: list-page subtitles on phones

Rule: phones hide the subtitle unless it carries something the screen does not show; then a one-line `brief` (or, for a
limit on the list, the count line) says it without adding a row of prose.

| Page | Subtitle | Phones | Why |
| --- | --- | --- | --- |
| Bug reports | "... Only admins can see these, including who sent them." | Brief: "Only admins see these, including who sent them." | Organizers use the portal too; nothing else on the page says reports and their senders are admin-only. Costs one 18 px line (first report 286 px before, 288 after at 390 px: the line sits in the 44 px title row; two lines at 320 px Spanish). The Opus reviewer would have kept it hidden; kept because the owner named this note and it is the only privacy statement on the page. |
| Audit log | "... Read-only; the latest 100 entries." | The count line says "Showing 25 of 100 entries from the latest 100" once the log holds 100 entries (all widths); the subtitle drops the window. | "Showing 29 of 29 entries" read as the whole history. Under 100 entries the list is the whole history and the line stays plain. No added height. |
| Dipbot (not a list) | "Work with Dipbot to plan your next event: answer four quick questions, ..." (41 to 61 px) | Brief: "Plan your next event with Dipbot." | The stepper already says the steps. |
| Events | "Everything your company can see in the DIP app." | Hidden | Says nothing the list does not. |
| Members | "Everyone at your company ... Open a person to see their details." | Hidden | Cards look tappable; the first row is already the lowest (364 px). |
| Challenges | "Plan the weekly challenge members see ..." | Hidden | The tabs and cards make the page clear. |

Info tooltips were rejected: phones have no hover, the icon needs a 44 px target in a full title row, and only people
who go looking would find the text.

### The #377 review leftovers

| Item | Fix |
| --- | --- |
| Spanish search placeholders cut at 320 px (measured: Members needs 218 px of 151, Audit 246 of 151, Events 150 of 138, Bug reports 156 of 151; English Members and Audit were cut too) | Placeholders name what the search matches in a few words: "Name, email or title", "Title or place", "Who, what or why"; es "Nombre, correo o cargo", "Título o lugar", "Quién, qué o por qué", "Texto, autor o pantalla". Labels keep the full wording. After: every placeholder fits at 320 px in both languages (widest: es Members 150 of 151 px). |
| Bug reports at 320 px: the reporter name cut ("Drew Dub…") beside its status chip | Below 480 px the status chip leads the facts line; the name keeps the top line. |
| Audit log at 320 px Spanish: Export CSV on its own row (header 107 px) | Export CSV is a `more` action: inline on wide screens, behind "More actions" on phones; the header is one row (55 px). |
| Challenges: an upcoming week said "Reviews open when the week starts", "None yet" and a dashed "Not open yet" box | The action cell is empty for an upcoming week (the phone card hides it); the note and "None yet" stay. |
| Dipbot interest names cut at 768 px ("Food & …", "Outdoo…") | Cards under 240 px give the name the whole first row; the meter moves to the end of the blurb row (the blurb gives way; full text in its title). 1440 px is unchanged. |
| Import's boxed steps and the Dipbot stepper looked unrelated (A13) | Kit `Stepper`: one hairline row of numbered steps, the current one underlined, done steps checked; pressable in Dipbot, informational in Import. Phones show equal numbered cells and one "Step 2 of 4: Match columns" line (Dipbot's tab row used to scroll sideways). |

Design review: three rounds (fresh Opus on the decisions and fresh Sonnet on the rest, then Opus, then Sonnet: PASS).
They caught the card's actions and Spanish text clipped at 320 px, the idea title cut at 320 px, "Regenerate" breaking
inside the word and "Elige hasta 3" splitting at 320 px Spanish; all fixed. Accepted trade-off: at 768 px the interest
blurbs truncate sooner so the names show in full.

A12, A13 and A17 are closed by this section. Still open: the "Dipbot suggests" bar is about 140 px on phones (Refresh and
Use suggestions wrap to two rows) and the A18 P3s.

## Follow-ups, November 30: server-side sort and the #380 leftovers

**Server-side sort.** Members, invited people and the Audit log used to sort only what was loaded: Members and the
roster sorted each 25-row page by name in the browser, and the Audit log reversed its latest-100 window for "oldest
first". Now the server orders the whole list and the portal never sorts rows it has:

| List | Orders | How |
| --- | --- | --- |
| Members (All, Active, Deactivated) | Name A to Z / Z to A; Points, most first (admins only) | `listMembersV1` `sortBy` `displayName` or `pointsBalance`, `sortDirection` |
| Invited and Revoked (and the invited section under All) | Name; Added, newest or oldest first | `listRosterV1` `sortBy` `displayName` or `createdAt` |
| Audit log | When, newest or oldest first | the direct `auditLog` query orders by `createdAt` in that direction, so "oldest first" reads the oldest 100 entries; the count line says "from the oldest 100" |

Wide screens sort with the column headers (`SortHeader`); phones get the same choice as a full-width select at the top
of the Filters panel (Audit had no phone sort before). Events, Themes and Challenges are loaded whole and keep
sorting in the browser. Bug reports and the challenge review queue have no sort control and keep their server order
(newest first). Name order is the stored code-point order (names that start lower-case or accented sort after Z).

**The #380 leftovers.**

| Item | Fix |
| --- | --- |
| "Dipbot suggests" bar about 140 px on phones (title, Updated, Refresh and Use suggestions on four rows) | Two rows, like the Ideas for you header: the title with Use suggestions, then "Updated ..." with Refresh and its cost. Measured: 88 px at 390 px English, 93 px at 320 px Spanish; 36 px at 1440 px (unchanged). |
| Three primary buttons on wide screens (two "Use this idea" and Next) | "Use this idea" is outline at every width; the wizard's Next (or Generate) is the page's one primary. |
| Dangling separator dots (A18: "hace 25 min ·", "Pittsburgh ·", "Meeple & Co ·") | Kit fact lines: `.facts` rows of `.fact` items draw each dot in the gap before a fact and clip sideways, so a wrapped fact starts its line clean. Used by the Audit, Events, Members, invited and Attendees phone lines and by every `PageHeader` `meta` line. |

Design review: two fresh Sonnet rounds. Round 1 (FAIL, no P1): the Spanish sort select was cut at 320 px (now a full-width
row), the Audit log had no phone sort (added), and the Attendees header still had a dangling dot (`page-meta` now uses the
same pattern); all fixed. Rejected: "nothing shows the sort while the Filters panel is closed" (the same pattern as Events;
the select is one tap away and the order is visible in the list), and "columns shift when the sort changes" (auto table
layout follows the visible rows). Round 2: PASS. Its touch-target P2 was checked in the DOM (sort select and Details are
44 px) and rejected; the Goal card truncation at 1440 px ("Friendly competi...") predates this change and stays open; the
320 px Spanish "Updated" line wraps like the Ideas for you header does.

Still open from A18: Import's "How it works" height, Account's raw time zone, the Events table Price/Going header
alignment and the event editor's repeated save errors.

## Follow-ups, November 30 (2): event points in the list and the last A18 items

| Item | Fix |
| --- | --- |
| Events list shows no points (owner request after #388) | A Points column after Price on wide screens (sortable; "Most points" in the phone sort), "Free · 25 points" over the venue in the mid-width sub line (a column there squeezed titles to 150 px in Spanish at 768 px), and "25 points" in the phone fact line. Points Dipbot chose carry the small Dipbot mark before the number (tooltip and screen reader text "Set by Dipbot"); points set by the rule or a person show the number alone. Read from the event document (`pointsValue`, `pointsSource`), so no callable or contract change. |
| Making room for the column | A full event shows its Full chip in place of its (full) meter, so Going narrows from about 165 px to 104 px in Spanish and event titles stay on one line at 1440 px. |
| Dipbot step 2 at 1440 px: "Friendly competi..." | The suggestion chip joins the name row only on cards 420 px and wider; narrower cards put it under the blurb, and the name wraps instead of ending in "...". Rows stay equal height (`grid-auto-rows: 1fr`). |
| Import's "How it works" taller than the file card | 13 px rules with tighter spacing, and a Show/Hide button in the panel header. It is open until this browser finishes an import, then folded to its title row (the admin's own Show/Hide is remembered). |
| Account's raw time zone | `timeZoneLabel()` (`lib/suggestions.ts`): Intl's generic name plus the city, "Pacific Time (Los Angeles)", "hora del Pacífico (Los Angeles)"; an unknown id falls back to the id. |
| Price/Going headers misaligned | Numeric sortable headers put the arrow before the label, so the label's right edge is the values' right edge (measured: Price, Points and Going within 0 px at 1440 px). |
| The editor's error summary repeats the field messages | The alert names the fields as links ("Title, Capacity"); each message stays under its field. A server field the form doesn't show keeps its message in the alert. A rejected save without fields is unchanged (one "Couldn't save" alert). |

