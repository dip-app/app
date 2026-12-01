# Work session

User: sandervonk
Date: 2026-11-30
Workstream: email-art-no-panel
Agent: Claude
Status: completed

## Summary

Remove the white rounded panel behind the mascots in the notification email header and footer images, per owner feedback.

## Changes

- scripts/generate-email-assets.sh: header and footer art drawn on transparent with no panel.
- apps/admin/public/img/email/header.png, footer.png and the -dark copies: regenerated.
- apps/admin/public/img/email/README.md, docs/design/stretch/email.md, gcp/functions/src/modules/email/domain/templates/layout.ts (comment): describe the panel-free art.

## Validation

- Regenerated with scripts/generate-email-assets.sh and checked both images visually; idea tiles left unchanged.

## Decisions

- One image per band stays (no light/dark swap). In dark mode the mascots' thin ink outlines are faint on #121318; the owner preferred no panel.

## Handoff

Deploy Hosting after merge so letsdip.work/img/email/ serves the new images; already-sent emails pick them up too.
