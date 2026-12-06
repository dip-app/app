# Work session

User: sandervonk
Date: 2026-12-06
Workstream: grader-readme
Status: completed

## Summary

Rewrote the root README for the 67-443 final grading rubric, which tells TAs to read the README first, build and run the app themselves, and give credit for an informative README. The old README described the app as a "development placeholder". Also refreshed stale status lines in milestone and contributor docs, and added a free-team signing block to the example xcconfig.

## Changes

- README.md: problem and audience, screenshots, a "For graders" quick start (XcodeGen, own signing team, Debug demo run, launch arguments), what the demo run cannot show, feature tables mapped to V1/V2 IDs, architecture and design decisions, test commands, team and process.
- docs/structure.md: Mermaid diagrams of modules, layers, runtime flow and design-system layering.
- docs/screenshots/: five downscaled JPEG screenshots (Home, chat, album, Rewards, admin portal).
- ui/Config/Local.example.xcconfig: commented "Graders / free Personal Team" lines (DEVELOPMENT_TEAM, DIP_ENTITLEMENTS = Config/DIP.entitlements); GOOGLE_REVERSED_CLIENT_ID is now commented, since Base.xcconfig already supplies the not-configured default.
- Contributor docs: AGENTS.md files, SESSION.md, CONTRIBUTING.md, PROVENANCE.md, templates, ADRs, design and ops docs now address contributors; session logs drop the Agent header, and scripts/session-log.py no longer asks for it (tests updated). Simulator names in docs are Sim-Base, Sim-DIP, Sim-Duo.
- Status lines: docs/milestones/V1.md, V2.md, v1/STATUS.md, v2/ONBOARDING_SPEC.md, AGENTS.md, ui/AGENTS.md, ui/README.md, CURRENT_STATE.md.

## Validation

- `python3 scripts/session-log.py check --self-test` and `python3 -m unittest discover -s scripts/tests -p "test_*.py"` passed (39 OK, 1 skipped).
- `python3 scripts/check-docs.py` passed (local Markdown links in 481 documents).
- Checked on the Mac (Xcode 27.2):
  - A clean worktree with no `GoogleService-Info.plist` and a Local.xcconfig holding only DEVELOPMENT_TEAM and DIP_ENTITLEMENTS = Config/DIP.entitlements: `xcodegen generate` and a Debug simulator build succeed.
  - On a fresh install, "Continue with Google" signs straight in as the demo member with no Google sheet. The tour follows, and Skip lands on Home.
- The README's `xcodebuild test ... -only-testing:DIPTests CODE_SIGNING_ALLOWED=NO` passes: 352 tests, 2 skipped, 0 failures.
  - Xcode 27.2 ships no "iPhone 17" simulator (its defaults are iPhone 17e, 18 Pro, 18 Pro Max and Air), so the README now names iPhone 18 Pro.

## Decisions

- The grading path is the Debug build with no Firebase config (PreviewAccountsRepository plus mock fixtures); live sign-in is offered to TAs on request.
- Light-only appearance and portal-only organizer tools are stated as deliberate design choices.

## Handoff

Team section lists the four members only, per Sander.
