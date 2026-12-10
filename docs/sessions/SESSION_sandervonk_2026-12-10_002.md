# Work session

User: sandervonk
Date: 2026-12-10
Workstream: home-joined-hide-points
Status: completed

## Summary
Two follow-ups on Home's event cards. A joined event now shows only its "Joined" chip, without the points chip. The "going" count now pops in after the attendee faces have landed, instead of appearing together with the first face.

## Changes
- DIPPhotoEventCard: the points chip (and its spoken reward) is hidden on joined cards. New `avatarCount` init parameter; the "going" chip pops in with the faces' spring once the last face has mostly landed (`DIPMotion.afterFacesDelay`), fading only with Reduce Motion.
- DIPMotion: `facePop`, `facePopDelay(index:)` and `afterFacesDelay(count:)` hold the face timing; DIPMediaStack's FacePopIn uses them, so the two stay in step.
- Home and the onboarding Discover & Join demo pass the number of faces.

## Validation
- The app builds for the iPhone simulator; Home captured with the reference fixture (joined cards without points; the going count lands after the faces).

## Decisions
At accessibility text sizes the faces are hidden, so the count appears right away there.

## Handoff
Rides the next batched TestFlight build with PR 432; no backend change.
