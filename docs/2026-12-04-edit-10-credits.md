# An edit or revision now costs 10 credits

- **Date:** 2026-12-04
- **Author:** Oljen
- **Written with:** Claude Code
- **Branch / PR:** `oljen/edit-10-credits`
- **Area:** `lib/creem/catalog.ts` (Sangeeths), `components/app-shell.tsx` and `components/landing/pricing.tsx` (Christian), `lib/config.ts`, `README.md`

## Summary

One autonomous edit or revision now costs 10 credits instead of 5. Pack prices are unchanged, so each pack buys half as many edits: Starter €5 = 2 edits, Creator €12 = 6, Studio €25 = 15. Every place that said "5 credits" now reads the number from `editCredits`.

## Why

A cost check on 4 December showed that Claude is almost all of an edit's cost. Each edit is planned and then reviewed by Claude Opus 5.5 through Claude Code at high effort. That's an estimated $0.30–0.80 typical, with code caps of $1.00 + $0.75 in `worker/claude-code.ts`. Boat machine time is under $0.01, and Creem takes 3.9% + €0.40 per payment, with VAT included in the price. At 5 credits per edit the bigger packs made very little profit, and heavy edits lost money. 10 credits roughly doubles the margin per pack without changing prices in Creem.

## What changed

- `lib/creem/catalog.ts`: `editCredits` is 10. The pack descriptions now say 2, 6 and 15 edits. `pricePerEdit` and the MCP tools already read `editCredits`.
- `components/app-shell.tsx`: the credits tooltip reads `editCredits` instead of a hard-coded 5.
- `components/landing/pricing.tsx`: the pricing list and text read `editCredits`. The free-credits line already divided by it.
- `lib/config.ts`, `README.md`: comments and text say 10 credits.
- Unchanged: plan renders (2 credits), analysis batches (1) and roasts (1).

## How to run and test

- `npm run typecheck` passes.
- Not clicked through in the browser. The changed texts are the sidebar tooltip, the landing pricing section and the billing panel's pack descriptions.

## Setup outside the repo

- The live Creem products were created with the old descriptions ("20 production credits. 4 edits or revisions…"). Edit them in the Creem dashboard under Products: Starter 2 edits, Creator 6, Studio 15. `npm run creem:setup` finds existing products and doesn't update them.
- `NEXT_PUBLIC_STARTING_CREDITS` in Vercel now buys half as many free edits; 20 means 2 free edits.

## Decisions and trade-offs

- Prices stay the same and the credits per edit change, so no new Creem products are needed and checkout keeps working.
- Credits already in accounts keep their number but buy half as many edits. This is fine for the hackathon, since live sales only started today.

## Open issues and next steps

- Replace the estimate with real numbers: divide a day's spend on the Anthropic usage page by that day's edits.
- Further margin options: lower the Claude Code budget caps, skip the review pass, or plan with a cheaper model. These are Rosalie's area.

## Notes for the next agent

- Always use `editCredits` (or `estimateCost`) for the price of an edit; never write the number into UI text.
