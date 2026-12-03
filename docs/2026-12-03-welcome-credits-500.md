# Welcome credits: 500 instead of 40

- **Date:** 2026-12-03
- **Author:** Sangeeths
- **Written with:** Claude Code
- **Branch / PR:** `feature/welcome-credits-500`
- **Area:** `lib/config.ts`, landing page pricing (Christian), README

## Summary

New creators now start with 500 credits instead of 40, which covers 100 edits or revisions at 5 credits each. The same number is the opening balance of each new Creem wallet, the welcome grant in the memory and Firestore stores, and the "credits to start" line on the landing page.

## Why

40 credits ran out after about eight edits, which is too fast while the team tests and demos the product.

## What changed

- **`lib/config.ts`:** `startingCredits` is now 500. It's read by:
  - `lib/projects/store.ts`: the welcome ledger entry for memory and Firestore users;
  - `lib/creem/wallet.ts`: `initial_balance` of a new Creem `production` credit account.
- **`components/landing/pricing.tsx`:** the "credits to start" line reads `startingCredits` instead of a hard-coded 40.
- **`README.md`:** the demo description says 500 starting credits.

## How to run and test

`npm run typecheck` passes. The landing page served by the dev server shows "500 credits to start". A brand-new account was not created, so the 500-credit welcome grant was not seen end to end.

## Setup outside the repo

None. The number only applies to accounts and Creem wallets created from now on.

## Decisions and trade-offs

- **Existing users keep their balance.** The demo user's Creem test wallet still holds 29 credits, because a wallet's opening balance is set only when it's created. Top it up by buying a pack with Creem's test card, or delete the wallet's account in the Creem test dashboard so it's recreated with 500.
- **Pack prices are unchanged.** The cheapest pack (20 credits for €5) is now small next to the welcome grant; revisit pricing after the hackathon.

## Open issues and next steps

- Older docs (`2026-12-03-firebase-backend.md`, `2026-12-03-creem-wallet-and-style-marketplace.md`) still mention 40 welcome credits; they describe the state at the time they were written.

## Notes for the next agent

- Change the welcome amount only through `startingCredits`; it is the single source for the stores, the Creem wallet and the landing page.
