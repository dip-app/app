# Work session

User: sandervonk
Date: 2026-12-03
Workstream: swift-cleanup
Agent: Claude
Status: completed

## Summary

Dead-code and debug-leftover cleanup on the Swift side (ui/: DIP app, DIPTests, ComponentPreview UI tests, ui/Packages). Periphery 3.8.0 scan of the DIP scheme (app, DIPTests, DIPUITests and the local packages it builds), each finding checked by grep across ui/ (package tests and the ComponentPreview host are not in the app index). Only declarations with no reference anywhere were removed. No behavior, UI, contract or stored-field changes.

## Changes

- Removed unused declarations: `demoPosition`/`demoWipe` (DemoSceneSupport), `TourLayout.perchSize`/`welcomeStage`/`perch`, `DemoCallout.minimumHold`, `actionTop` in DiscoverJoinScene and PeopleInviteScene layouts, `FaceRig.with(gaze:)`/`with(eyeOpen:)`, `OnboardingTheme.onAccent`, `OnboardingTourModel.cancel()`, `ChallengeSubmissionModel.canSend`, `MockSubmissionSource.failStream(_:)`, unused `dynamicTypeSize` environment reads (BugReportSheet, DIPNotificationsScreen).
- Packages: `DIPNotificationsModel.clearMarkAllError()`, `DIPAppViewModel.dismissCommandError()`, `DIPInvitesModel.dismissRowError(_:)`, `DIPMockRepository.subscriberCount`, the no-argument `DIPMockFixtures.photoCommentReview` (the `count:` overload stays), `DIPAlbumSaveProgress.spokenLabel`, `DIPSubmissionCopy.sheetTitle` plus its catalog key `submission.copy.sheetTitle`.
- Unused parameters of private helpers dropped: AccountsStageView `face(_:formation:)`, DIPSegmentedToggle `choose(_:geometry:)`, photo comments `bubble(_:index:)`, OnboardingTourView `stageCard`/`accessibleLayout` layout argument, DIPPrototypeApp `eventsPhase` snapshot argument.
- Unused imports: DIPAccounts in MemberEventAppRepository, DIPCore in AdminPortalScreen and PushQuickActionTests.
- Debug leftover: `print("Album geometry", ...)` in ComponentPreview ScreenFlowTests.

## Validation

- `npm run test:swift`: passed (DIPContracts, DIPDesignSystem, DIPAccounts, DIPCore incl. 353 XCTest + 55 and 33 Swift Testing tests, 0 failures).
- `xcodegen generate`, then `xcodebuild build-for-testing -scheme DIP -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO`: TEST BUILD SUCCEEDED; no new warnings in touched files.
- `xcodebuild test-without-building -only-testing:DIPTests` on iPhone 17e simulator: 349 tests, 2 skipped, 0 failures.
- `python3 scripts/ios-i18n-check.py`: OK (1153 keys) after removing the catalog key.
- Not run: DIPUITests and the ComponentPreview UI tests (no UI-test code or launch fixtures changed; the only UI-test edit removes a `print`).

## Decisions

- Kept everything Periphery flagged in DIPContracts and Tokens.generated.swift (generated; never hand-edited).
- Kept package APIs whose only callers are package tests (tested domain rules such as ShakeGate, participation rules, calendar overlap, mock-repository fault injection).
- Kept SwiftUI preview hosts, launch-argument fixtures (`--screen=`, `--mock-member`, `--calendar-*`, `--notifications-push=`) and Debug-only Duo diagnostics (`DIPDuoProbe`, intentional, Debug-only Logger).
- Did not touch DIPHomeComponents.swift, DIPDuoShell.swift or MemoriesScene.swift (concurrent My Events icon PR); their findings are listed in the PR.
- No string or asset removals beyond the one key: the i18n check already rejects unused catalog keys, and every asset set is referenced (LaunchBackground/LaunchLogo via project.yml).

## Handoff

Kept-but-suspicious items are listed in the PR body for owners to decide: unused stored factories in DIPMemberHome (invites/notifications/notification preferences), unused `auth` in FirebaseEventReadSource, `MemberChat.stopChat()` protocol requirement, `DIPAssignedAvatar`, `DIPHaptics.prepare(_:)`, `DIPSubmissionPolicy.maxProgress`, `CrewMember.demoName`, `OnboardingMotion.expand`, the unused `title:` parameter of the event-details `metadataRow`, and the DIPHomeComponents findings.
