# Creem live payments: real customers can buy credit packs and styles

- **Date:** 2026-12-04
- **Author:** Oljen
- **Written with:** Claude Code
- **Branch / PR:** `oljen/creem-live`
- **Area:** `lib/creem` and `scripts/creem-setup.ts` (Sangeeths), `components/dashboard/billing-panel.tsx` and `components/marketplace/style-marketplace.tsx` (Christian), `lib/config.ts` (Oljen)

## Summary

The app can now take real payments through Creem. A live Creem API key (`creem_…`) switches the app to Creem's live API; a test key (`creem_test_…`) keeps today's test mode, and no key keeps the free demo. The number of free credits a new account gets is now a setting, so live accounts don't start with 100 free edits.

## Why

The Train Hack is judged partly on real sales paid through Creem, counted from 08:20 on 4 December. The app refused every key that wasn't a test key and only called `test-api.creem.io`, so no real customer could pay. New accounts also got 500 credits (100 edits), which leaves nothing to buy.

## What changed

- `lib/creem/client.ts`: `CreemMode` is `mock | test | live`. `creemMode()` picks `live` for a `creem_…` key that isn't a test key. `creemApiBase()` is now a function: `https://api.creem.io` in live mode, `https://test-api.creem.io` otherwise. New `matchesCreemMode(mode)`: Creem marks live checkouts and refunds `prod`, so a test payment never unlocks anything in live mode, and a live one is ignored in test mode.
- `lib/creem/index.ts`: checkouts return the current mode; fulfilment, read-back, refunds and webhooks work in both test and live mode and check the environment with `matchesCreemMode`.
- `lib/creem/styles.ts`: style products, splits and license checkouts work in live mode too.
- `lib/creem/wallet.ts`: the Creem customer-credits wallet stays **test-only**. In live mode, balances and the ledger stay in the app's store (Firestore with `DATA_MODE=firebase`), because the wallet would create real Creem customers with placeholder `@example.com` emails.
- `scripts/creem-setup.ts`: accepts a live key and prints which environment it sets up. In live mode it creates the three credit packs and the seeded style's product, but not the public `ARCTIC25` code (it's written in this public repository) or the demo author's sandbox split.
- `components/dashboard/billing-panel.tsx`, `components/marketplace/style-marketplace.tsx`: redirect to Creem in test and live mode; the test-card hint only shows in test mode, and live mode says "Secure checkout by Creem".
- `lib/config.ts`: `startingCredits` reads `NEXT_PUBLIC_STARTING_CREDITS` (default 500, unchanged). `NEXT_PUBLIC_` so the landing page's pricing shows the same number.
- `.env.example`: documents live keys and `NEXT_PUBLIC_STARTING_CREDITS`.

## How to run and test

- `npm run typecheck` passes.
- Without a Creem key the app still runs the free demo (the running dev server uses no key).
- The store "Polar Influencers" is approved for live payments. A live key made in Creem (Settings → API keys, Test mode off, full access) answered a read-only product search with HTTP 200.
- `npm run creem:setup` with that key created the live products (the first try timed out on the train Wi-Fi; the rerun found nothing half-made, and the store has exactly these four):
  - Starter pack `prod_2MMVXySBwSOg267QzAuqAZ` (€5)
  - Creator pack `prod_a98TeKMRjyqexBKOUbzbe` (€12)
  - Studio pack `prod_4ApddguAHoXKSTv0yyH5SQ` (€25)
  - Style "Arctic Cold Open" `prod_4vQQaImAZfl9Dm2Yr7JUPN` (€9)
- **Not tested yet:** a real live purchase end to end, and live webhooks.
- To test live once a key exists:
  1. Put the live key in `CREEM_API_KEY` in `.env.local` and set `NEXT_PUBLIC_STARTING_CREDITS` (for example 10).
  2. Run `npm run creem:setup` once, which creates the live packs.
  3. Restart `npm run dev`, buy the Starter pack with a real card, and check that the credits arrive. Refund it from the Creem dashboard afterwards; team purchases don't count as sales.

## Setup outside the repo

- Creem store "Polar Influencers" (Sangeeths and Oljen have access) is live. The live API key is in Oljen's `.env.local` and goes into Vercel's Production environment variables. **Ask Oljen or Sangeeths for it privately.** Never commit it. It was shared in a chat, so replace it after the hackathon.
- Env variables:
  - `CREEM_API_KEY`: a live key here means real charges.
  - `CREEM_WEBHOOK_SECRET`: optional; it needs a live webhook in Creem pointing at a public URL (`/api/webhooks/creem`). Without one, payments still confirm through the read-back when the buyer returns to the app.
  - `NEXT_PUBLIC_STARTING_CREDITS`.
- The app is deployed on Vercel. Set `CREEM_API_KEY` (live) and `NEXT_PUBLIC_STARTING_CREDITS` in the Vercel project's Production environment variables and redeploy after this change is merged.

## Decisions and trade-offs

- **The key decides the mode.** No separate "live" switch: a live key is already a deliberate choice, and test keys keep working exactly as before.
- **App ledger, not Creem's wallet, in live mode.** That avoids fake customer emails in a real Creem store. The Firestore ledger is the same one used in test mode with `CREEM_WALLET=off`.
- **No public discount code in live mode.** Anyone reading the repository could use `ARCTIC25`. Create live discount codes in the Creem dashboard if the team wants a promo.
- **500 free credits stay the default** so nothing changes for the team's local demos; set the variable low for selling.

## Open issues and next steps

- Add a live webhook in Creem pointing at the Vercel URL (`/api/webhooks/creem`) and set `CREEM_WEBHOOK_SECRET` in Vercel.
- The live products are named "Creator Studio …" (the old name); rename them to Atelier in the Creem dashboard if wanted. The app finds them by external ID, so names can change freely.
- Decide the free credits and prices for live sales. The packs are €5 (20 credits), €12 (60) and €25 (150).
- The style marketplace in live mode needs real author payout details; the seeded demo style has no live split.

## Notes for the next agent

- Check `creemMode() !== "mock"` for "Creem is configured". Don't compare with `"test"` anymore, or live mode silently falls back to free grants.
- Creem calls this environment `prod` in checkout and refund objects; the app calls it `live`.
