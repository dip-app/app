# Activity chat

DIPActivityChatScreen is a native composition of DIPMessageComposer, DIPConversationBubble, shared fonts/colors and media rendering. No exact high-fidelity chat frame was supplied; this screen is not a pixel-perfect claim against another page's reference.

Inputs are eventTitle, observed DIPMessage values, currentUserID and an asynchronous throwing onSend(messageID:text:) callback. The view owns only composer text, focus, pending/error state and a retained send intent. It never appends messages locally. New observed messages scroll into view; the composer respects the keyboard and allows multiple lines without automatically opening the keyboard on presentation.

Blank, over-2,000-character and in-flight submissions are disabled. A failed submission retains its draft and retry identity. Retrying unchanged text reuses the message ID so the repository can make delivery idempotent; editing creates a new send intent. A successful command acknowledgement clears the draft; repository observation supplies the message bubble. Errors remain visible and retryable.

The composition root supplies DIPAppViewModel.sendMessage(eventID:messageID:text:). DIPRepository owns author identity, attribution, timestamps and persistence policy. DIPMockRepository implements process-lifetime behavior; a future Firebase adapter must enforce participation, authorization, validation and idempotency under the reviewed V2 contract. See [repository boundary](../../../../docs/contracts/ui-repositories.md). No Firebase call, authentication check or cloud persistence is performed by the view.

Stable identifiers include event.chat.message, event.chat.send, event.chat.error, event.chat.retry, event.chat.empty and event.chat.message.<messageID>. Done dismisses the sheet. Package and simulator evidence belongs in the session/review notes; rendering this screen alone does not establish backend readiness.

November 2 review hardening: participants use the same observed joined gate as detail; no alternate chat entry bypasses joining. Initial history opens at the latest message; incoming additions follow only when near the bottom, while own sends/composer focus reveal the latest messages. The mock enforces joined-only sending as preview behavior, not production authorization. Final captures distinguish focused input from a real software keyboard; absent keyboard evidence must remain explicitly unverified.


Consecutive messages group when adjacent sender IDs match, timestamps are nondecreasing and at most five minutes apart, and both fall on the same local calendar day. Names are not grouping identities. The first bubble carries the author label; the last carries the avatar/time; internal bubbles keep compact spacing and alignment. Per-message accessibility values retain sender/time. Grouping is a pure presentation projection; message IDs, order, retry behavior and repository observation are unchanged.

## Photos, reactions and typing (December 6, 2026)

These match the promo's chat scenes.

- **Photos in the conversation.** Album photos appear as their own 220×165 bubbles (radius 20, no caption), placed by `createdAt` among the messages (`DIPChatTimeline`). They group with the same author's messages under the usual five-minute rule. Tapping a photo opens it in the album viewer. Albums now open when the activity starts, so photos shared during the activity show up here live. The composer's photo button (solid, pressable) sends picks through the shell's `AlbumUploadQueue`. While a photo uploads it shows as the member's own photo with a small progress ring; if the upload fails, it offers retry and remove.
- **Photo status pill.** One white card-style pill (`DIPChatPhotoStatusPill`) floats above the composer. It composes design-system pieces: the floating card surface (`dipFloatingCardSurface()`: card radius, hairline border, soft shadow), `DIPThumbnailStack`, `DIPLinearProgressBar` and `DIPStatusIconBadge`. While the member's own photos upload it shows up to three stacked thumbnails, "Adding N photos", "K of N sent" and a thin progress bar (sent photos count fully, uploading ones by their fraction). N counts the whole run: every photo picked since the queue was last idle (`ChatUploadRun`), including drafts that already left the queue. When the run lands it shows "N photos added to the album" for 2.5 s (tap opens the album); if some failed it shows "K of N sent · M failed" with Try again, which retries every failed photo. Otherwise it shows "N new photos" for photos other people added since the chat opened, and opens the album. Own uploads take priority. The mapping is the pure `ChatPhotoStatus.display(run:newPhotoCount:)` with `ChatUploadRun`, in `ChatPhotoStatus.swift` (tests: `DIPTests/Events/ChatPhotoStatusTests`). VoiceOver reads the pill as one element (for example "Adding 3 photos, 2 of 3 sent", updating frequently).
- **Reactions.** Double-tap any message or photo to give or take back a heart. A big heart pops (fade only with Reduce Motion) and `DIPHaptics.commit()` plays. Long-press opens the menu: Heart / Thumbs up (or Remove …) and Copy for text. Text selection is off while reactions are available, so long-press goes to the menu. Each member has one reaction per item.
  - **Chips:** pressable white pills that straddle the bubble's bottom-left corner on the member's own items and bottom-right on others'. A count appears from 2. The member's own reaction is tinted.
  - **VoiceOver:** each bubble's label includes the counts. The actions rotor offers Heart, Thumbs up and their Remove forms. The chips stay separate buttons.
- **Typing.** A grey three-dot bubble shows "Sam is typing…", "Sam and Ana are typing…", or "Several people are typing…". The repository writes `typing/{uid}` at most every 4 s with an 8 s lifetime and deletes it when the draft empties or the sheet closes. The view hides entries whose `expiresAt` has passed.

Identifiers: `event.chat.photo.<photoID>`, `event.chat.<message|photo>.<id>.reaction.<heart|thumbs_up>`, `event.chat.typing`, `event.chat.addPhoto`, `event.chat.newPhotos`, `event.chat.uploadProgress`, `event.chat.uploadDone`, `event.chat.uploadFailed`, `event.chat.uploadRetry`, `event.chat.upload.<uploadID>`.

Fixture: `--chat-upload-fixture=progress` or `=done` adds the upload pill mid-run or finished, for captures. `--screen=chat` (or `--chat-photos-fixtures`) opens Puppy Yoga's chat with messages, three photos, reactions and someone typing. Under a Spanish locale the messages are in Spanish. UI tests: `DIPUITests/ChatReactionsUITests`.

## Album hearts, invite toast and challenge reward (December 6, 2026, batch 2)

- **Album tile hearts.** Each album tile has a white heart pill (heart / heart.fill with a count). It writes the same `reactions` documents as the chat (`targetType` photo), so a heart given in either place shows in both. It is optimistic; if the write fails, the heart goes back and a toast explains. It only shows to members who joined the event. The Firestore rules now allow photo reactions from the event's start with no end date, so old albums can still be hearted. Message reactions still close 24 h after the event ends. Identifier: `album.photo.<photoID>.heart`.
- **Invite toast.** After an invite is sent, "Invitation sent to <first name>." drops in at the top of the invite sheet for 2.5 s (`invite.toast`).
- **Challenge reward (preview).** Rewards shows an unlocked challenge-reward card ("Unlocked" tag, "Show code" sheet with a copy button). It is mock content, shown only to members without live event data, and its code is a placeholder until a rewards backend exists.
- **Challenge pushes open the challenge.** `dip://challenges/<id>` links (the weekly challenge push and the new "Challenge ends tomorrow" push) open that challenge's page once the member's shell is ready.

UI tests: `DIPUITests/PromoInteractionsUITests`.
