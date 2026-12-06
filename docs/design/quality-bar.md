# Quality bar (November 2026 polish program)

The owner's goal: Fortune 500 levels of polish, quality, interaction and design attention across the iOS app, the admin portal, the public site, emails and Dipbot. The app currently lags the admin site; the admin site needs more attention to layout, components, interaction density and dynamic content.

## What "done" looks like
- **Craft:** consistent spacing rhythm, type scale, alignment, color use and iconography from the design system; no one-off styles where a shared component exists; nothing clipped, overlapping or misaligned at any supported size or language.
- **Every state designed:** first run, loading (skeletons shaped like the content, no spinners for page content), empty (helpful, with one next step), partial, error (shared friendly alert, retry), offline, success, disabled with a reason, long content, Spanish.
- **Interaction:** immediate feedback within 100 ms (pressed states, optimistic updates with rollback), motion that explains change (150 to 300 ms, easing from the shared motion tokens, reduced-motion respected), haptics on iOS only where meaningful, keyboard support and visible focus on the web, no layout shift.
- **Density and dynamism:** show the right amount of information for the task (dense where admins scan and compare, calm where members browse), live or recent data where it matters (counts, activity, freshness labels), progressive disclosure instead of walls of controls.
- **Content:** plain, warm, specific copy; one voice across app, site, email and push; numbers formatted for the locale; no raw codes or provider names.
- **Accessibility:** WCAG AA contrast, 44 pt/px touch targets on phones, VoiceOver and screen-reader names and order. Large text sizes (Dynamic Type, browser zoom) are out of scope by owner decision.
- **Performance:** fast first paint, no jank while scrolling or animating, images sized and lazy where possible.

## How every owner works
- Audit first with screenshots (simulator for iOS, mock-mode headless browser for the web) and write the findings, ranked, in your area doc under `docs/design/polish-2026-11/<area>.md` before changing code.
- Use the shared review protocol in `docs/design/design-review.md`: fresh reviewers, before and after screenshots, iterate until PASS (max 3 rounds per screen), record what the review changed.
- Split work deliberately: keep design judgment, reviews, prompt and model work and anything subtle with the area owner; screenshot sweeps, measurements, mechanical migrations and test writing can run in parallel. Never two writers on the same files.
- Ship in full-size PRs to main (several per owner is fine), never merge, never deploy, never upload TestFlight.
- Owner rules that still apply: targeted tests only (no full suites), one iOS build at a time with the shared simulator lock `/tmp/dip-sim-lock` and bounded waits, delete build output you create, no unbounded wait loops, kill every helper process before finishing, no attribution lines in commits or PRs, English and Spanish strings through the catalogs, regular iPhone behavior only changes where the polish intends it.
