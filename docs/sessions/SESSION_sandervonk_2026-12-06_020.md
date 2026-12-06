# Work session

User: sandervonk
Date: 2026-12-06
Workstream: chat-polish
Agent: Claude
Status: completed

## Summary
Polish sweep after the promo batches. Fixes Sander's notifications bug (a full list could not scroll, swipes held the rows' pressed look, and the pressed overlay was a capsule instead of the card corners), plus chat day separators and steadier reaction state.

## Changes
- ui/DIP/Features/Notifications/DIPNotificationsScreen.swift: on iOS 18+ the swipe-to-read uses a UIKit pan that only begins for a leftward, mostly horizontal drag (the SwiftUI DragGesture on every row blocked the scroll view once rows filled it); iOS 17 keeps the DragGesture. Row press overlay uses the card radius. The swipe decides its direction from the distance moved (a slow drag has almost no velocity, so slow swipes never started). A touch that ends a scroll no longer opens a row (iOS 18+ onScrollPhaseChange guard): resting a finger on a row and then dragging used to open it on release.
- ui/DIP/Features/Chat/DIPActivityChatScreen.swift: day separators read Today, Yesterday, "Thu, Dec 4" (this year) or the full date (other years), and are VoiceOver headers. Pending reactions are pruned only once the server shows them, and a failed older write no longer erases a newer tap's pending state.
- ui/DIP/Resources/Localizable.xcstrings: chat.day.today and chat.day.yesterday (en, es).
- ui/DIPTests/Events/ChatDaySeparatorTests.swift: separator wording tests.
- ui/ComponentPreview/UITests/NotificationsTests.swift: full list scrolls when drags start on rows; rest-then-drag scrolls without opening; swipe left marks read.
- ui/project.yml: MARKETING_VERSION 0.1.19 for the TestFlight build with these fixes.

## Validation
On the Mac (iPhone 18 Pro Max simulator, iOS 27.2): DIPTests/ChatDaySeparatorTests 2/2; PreviewUITests/NotificationsTests 11/11. The new full-list scroll test fails on the old screen code and passes with the fix. scripts/ios-i18n-check.py and scripts/session-log.py check pass. Hand-checked scroll, rest-then-drag, slow and fast swipe-to-read, and tap-to-open; screenshots on branch screens/notifications-fix.

## Decisions
Used UIGestureRecognizerRepresentable (iOS 18) rather than dropping swipe-to-read; VoiceOver keeps the Mark as read action. Kept the separator change inside the chat screen (static helper) instead of a new DIPCore formatter, since only the chat uses it.

## Handoff
No follow-up needed beyond the usual TestFlight upload; App Store screenshots wait for disk space on the Mac.
