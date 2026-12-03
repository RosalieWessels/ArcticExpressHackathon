# Creem payments: credit packs and agent payments

- **Date:** 2026-12-03
- **Author:** Sangeeths
- **Written with:** Claude Code
- **Branch / PR:** `feature/creem-payments`
- **Area:** `lib/creem`, `lib/mcp`, `components/dashboard`, `scripts/creem-setup.ts`

## Summary

Creator Studio sells production credits through Creem (5 credits per edit or revision). Creators buy one of three one-time packs on the dashboard, and AI agents connected over MCP can ask the user to buy credits when they run out. A real Creem test-mode purchase has been completed: the Starter pack with `ARCTIC25` cost €3.75 and added 20 credits exactly once.

## Why

The V0 sold a single hard-coded 20-credit pack, had no history, and only accepted one webhook signature format. The Arctic Express main track requires a working Creem integration. Selling credits to both humans and agents shows off Creem's merchant-of-record checkout and its focus on agent commerce.

## What changed

- `lib/creem/catalog.ts`: the three packs (Starter 20 credits / €5, Creator 60 / €12, Studio 150 / €25), the edit cost, and the `ARCTIC25` code. Clients send only a pack ID, never a Creem product ID or price.
- `lib/creem/client.ts`: a small `fetch` client for `https://test-api.creem.io` with zod response schemas. It refuses any key that doesn't start with `creem_test_`.
- `lib/creem/index.ts`:
  - Checkout creation sends `request_id`, `success_url`, `discount_code` and `metadata`.
  - `getCheckoutStatus` reads a pending checkout back from Creem.
  - The webhook handler accepts both signature formats, ignores replayed event IDs, grants credits on a paid `checkout.completed`, and removes credits proportionally on `refund.created`.
- `lib/creem/credits.ts`: a credit ledger (welcome, purchase, edit, restore, refund) with the running balance. Jobs record their spend against the job ID.
- `app/api/billing/*`: `GET /api/billing` returns the balance, packs and recent activity. `POST /api/billing/checkout` takes `{ packId, discountCode? }`. `GET /api/billing/checkouts/:requestId` returns a checkout's state.
- `lib/mcp/index.ts`:
  - New tools: `list_credit_packs`, `request_credits`, `get_checkout_status`, `get_billing_history`.
  - When `edit_video` runs out of credits, its error tells the agent how to buy more.
- `components/dashboard/billing-panel.tsx` and `app/globals.css`: pack cards, discount field, confirmation after returning from Creem, and recent activity.
- `scripts/creem-setup.ts` (`npm run creem:setup`): creates the packs and discount in Creem test mode. It finds existing ones by `external_id` and code, so it's safe to rerun.

## How to run and test

- **Demo mode (no key):** `npm run dev`. Buying a pack on the dashboard adds credits immediately.
- **Creem test mode:**
  1. Put `CREEM_API_KEY` in `.env.local`.
  2. Buy a pack on the dashboard.
  3. On Creem's checkout, pay with test card `4111 1111 1111 1111`, any future date and any CVC. Card `4507 9900 0000 0028` gets declined.
  4. Creem sends you back to `/dashboard?checkout=<requestId>`, and the dashboard waits until the credits arrive.
- **Agent flow:** connect an MCP client to `http://localhost:3000/api/mcp`.
  1. Spend credits with `edit_video` until it returns 402.
  2. Call `request_credits`, open the checkout URL and pay.
  3. Poll `get_checkout_status` until it shows `paid`.
- **Verified:**
  - Typecheck passes.
  - Demo-mode API, MCP and dashboard work.
  - A real Creem test purchase completed, and credits were granted once.
  - A test script with Creem's API faked passed for both signature formats, replays, wrong product or mode, read-back, and partial, full and discounted refunds. That script isn't in the repo yet.
  - **Real webhook delivery:** a test-mode refund of that order through Creem's API (`POST /v1/refunds`) made Creem send `refund.created` through the tunnel. The app removed the 20 credits within 5 seconds, with Creem refund ID `ref_6Su14waPM7u3nhx3zmIIbf`.
  - Signed requests in both signature formats are accepted through the tunnel with the real secret. Unsigned requests get 401.

## Setup outside the repo

- The Creem account (store "Polar Influencers") is in **test mode**.
- Test API key "Creator Studio hackathon team (test)": **ask Sangeeths for it privately.** Never commit it. `.env*` is gitignored.
- Test products, already created, so teammates don't need to run setup: Starter `prod_f4mKlVUEmJjZ9c3DU1Nku`, Creator `prod_6IoayPvfC0trr8xNKkL6Id`, Studio `prod_4yfFvUMx6XWJUtnAtLdInY`. Discount `ARCTIC25` is `dis_2cv8Zks1OlX78e79YChVTR`.
- Env variables:
  - `CREEM_API_KEY` (required for test mode).
  - `CREEM_WEBHOOK_SECRET` (optional).
  - `CREEM_CURRENCY` (optional, used by setup, default EUR).
  - `CREEM_PRODUCT_ID` was removed.
- **Webhook** "Creator Studio local (tunnel)", `wh_test_1ARYJpxeX68yOE2RlDt95C`, subscribed to all 19 event types.
  - It points to a Cloudflare quick tunnel on Sangeeths' laptop: `cloudflared tunnel --no-autoupdate --url http://127.0.0.1:3000`, then `https://<random>.trycloudflare.com/api/webhooks/creem`.
  - The tunnel address changes every time `cloudflared` restarts. Update it in Creem under Einstellungen → Webhooks → Bearbeiten.
  - While the tunnel runs, the dev server is public. Stop it when you're not demoing.
- `CREEM_WEBHOOK_SECRET` (`whsec_…`) belongs to that webhook. Ask Sangeeths for it privately.
- Teammates' local servers don't receive webhooks; payments still confirm through the read-back. For your own webhook, start your own tunnel and add a second webhook in Creem.

## Decisions and trade-offs

- **Plain `fetch` instead of `@creem_io/nextjs`:** that adapter's checkout and portal routes accept product and customer IDs from the browser. Our server-owned routes avoid that. Request fields were checked against the official `creem` TypeScript SDK (v2.3.0) source.
- **Confirmation by reading the checkout back:** while a checkout is pending, the status route asks Creem's API, so payments are confirmed on a laptop without a webhook. Webhook and read-back share one function that grants each checkout at most once. It checks the request ID, checkout ID, product, mode and that the order is paid.
- **Both webhook signature formats:** Creem's SDK accepts Standard Webhooks (`webhook-id`, `webhook-timestamp`, `webhook-signature`) and the legacy hex `creem-signature`. The V0 handled only the legacy one.
- **Test mode only:** live keys are refused on purpose for the hackathon.
- **In-memory ledger:** balances reset when the server restarts, which is acceptable for V0.

## Open issues and next steps

- For a stable webhook address, deploy the app, or use a named Cloudflare tunnel instead of a quick tunnel.
- Move balances, the ledger and checkouts to Firestore transactions (Oljen's area).
- Stretch goals:
  - A monthly creator subscription with credits, plus a customer portal link (`POST /v1/customers/billing`).
  - Syncing to Creem's native customer credits (`/v1/customer-credits/*`).
  - SplitsHub revenue splits for creators whose style profiles are used.
- Add the faked-Creem flow test to the repo as an npm script.

## Notes for the next agent

- `store()` keeps state on `globalThis` across hot reloads. When you add a field to the store, also backfill it in `store()` (see `lib/projects/store.ts`).
- In a Creem order, `amount` is the list price. With a discount the customer pays `amount_due` / `amount_paid`. Use those for refund maths.
- `getCheckoutStatus` returns `credits` (the pack size) and `balance` (the account total). Don't merge them; that bug already happened once.
- `POST /v1/refunds` takes `{ transaction_id }` (from `order.transaction`) and answers only `{ status: "pending" }`. The refund details arrive in the `refund.created` webhook.
- The dashboard UI lives in Christian's area (`components/`, `app/globals.css`). Coordinate UI changes with him.
- Creem's docs pages for endpoints were partly unreachable. The `creem` npm package source (`src/funcs`, `src/models/components`) is the reliable reference for paths and snake_case fields.
