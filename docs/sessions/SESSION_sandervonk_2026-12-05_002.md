# Work session

User: sandervonk
Date: 2026-12-05
Workstream: ai
Agent: Claude
Status: completed

## Summary

Issue #260: OpenAI shuts down gpt-4o-mini on January 14, 2027. Every OpenAI step (drafting, ideas, Suggest challenge, decision fallbacks, event points) now defaults to gpt-6-luna, the best-judged, fastest and cheapest model of the live Dipbot comparison in docs/design/polish-2026-11/dipbot.md.

## Changes

- `aiConfig.ts`: `DEFAULT_GENERATE_MODEL` and `DEFAULT_DECISION_MODEL` are gpt-6-luna; event points reuse the decision default.
- `ideas.ts`, `suggestTheme.ts`: fallback settings name gpt-6-luna.
- Unit tests: default expectations updated (reasoning output ceilings 12,000 and 2,000); the OpenAiLlm and OpenAiDecisions tests pin gpt-4o-mini so the chat-model request shape stays covered.
- Eval harnesses default to gpt-6-luna.
- Docs: ops env table, shutdown note, cost and worst-case estimates (`docs/ops/ai-events.md`), design doc question 9, dipbot.md, STRETCH_GOALS.

## Validation

- `npm test` in gcp/functions: 1,798 pass, 0 fail. `npm run typecheck` and `npm run test:docs` pass.
- No new live eval: the Dipbot comparison already ran gpt-6-luna live on drafts, ideas, themes and decision fallbacks.

## Decisions

- Worst-case reservations grow (drafts about $0.023, ideas $0.0275, themes $0.0153) because reasoning models get larger output ceilings; typical spend drops about 40%. Budget caps are unchanged.

## Handoff

- Reaches production with the next functions deploy (Sander). Remove any `AI_MODEL_*` override that still names gpt-4o-mini.
