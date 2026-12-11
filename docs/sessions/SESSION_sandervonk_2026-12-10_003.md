# Work session

User: sandervonk
Date: 2026-12-10
Workstream: home-joined-blur
Status: completed

## Summary
A joined event's card on Home now shows its photo blurred under a light purple wash, with a white "Joined" chip. This replaces the purple outline. Cards for events the member hasn't joined are unchanged.

## Changes
- DIPPhotoEventCard: joined cards blur the photo (radius 6) under a 30% #7B88FA wash and drop the outline. The "Joined" chip is white with a purple check, like the "going" chip, because a purple chip gets lost on the purple photo.

## Validation
- The app builds for the iPhone 18 Pro Max simulator; Home captured in `--mock-member` in English and Spanish, and with an unjoined event that keeps its sharp photo and points.
- `swift test` in DIPDesignSystem and `scripts/ios-i18n-check.py` pass.
- Not checked: a physical device and the open-Duo grid.

## Decisions
The owner chose this from five looks (outline, wash, blur, tint, wash and outline). A design audit recommended tint. Its concern with blur was that the venue can't be recognized and the card may look like it is still loading; text contrast on blur passed.

## Handoff
Rides the next batched TestFlight build; no backend change. The five-look comparison is joined-looks-sheet.png on the screens/home-joined branch.
