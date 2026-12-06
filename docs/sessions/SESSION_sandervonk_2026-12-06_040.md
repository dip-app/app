# Work session

User: sandervonk
Date: 2026-12-06
Workstream: release-0.1.20
Status: completed

## Summary
Release prep for TestFlight 0.1.20. This build covers the polish sweep (#420) and the promo features (#423). Also includes Sander's album Save button change and the notes for functions deploy `deploy-20261206-7`.

## Changes
- ui/DIP/Features/Album/DIPAlbumScreen.swift: the album's save pill uses the iPhone "save to library" icon (`square.and.arrow.down`) and says "Save", because "Save all" was cramped. The VoiceOver label "Save all photos", its hint and the `album.save-all` identifier are unchanged.
- ui/DIP/Resources/Localizable.xcstrings: "Save" (es "Guardar", tlh "pol", needs review) replaces "Save all". Nothing else used "Save all".
- ui/project.yml: MARKETING_VERSION 0.1.20.
- CURRENT_STATE.md: added the `deploy-20261206-7` note (getRewardCodesV1 created, 85 functions ACTIVE).
- docs/ops/deploy-runbook.md: the tools table now says Node 22 for the functions deploy shell, matching the deploy steps.

## Validation
- On the Mac (Sim-DIP, iPhone 18 Pro, iOS 27.2): the album shows the new Save pill.
- AlbumFlowUITests pass.
- scripts/ios-i18n-check.py passes.

## Decisions
Kept the accessibility label as "Save all photos", so VoiceOver still says what the shorter button does.

## Handoff
TestFlight 0.1.20 is uploaded after this merges.
