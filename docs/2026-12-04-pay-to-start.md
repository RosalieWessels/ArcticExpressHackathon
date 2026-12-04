# Pay to start: new accounts buy a pack before using Atelier

- **Date:** 2026-12-04
- **Author:** Oljen
- **Written with:** Claude Code
- **Branch / PR:** `oljen/pay-to-start`, fix in `oljen/paywall-credits`
- **Area:** `lib/creem` (Sangeeths), `lib/jobs/index.ts` (Oljen), `components/page-shell.tsx`, `components/paywall-gate.tsx`, `components/dashboard/billing-panel.tsx` (Christian)

## Summary

With `REQUIRE_PURCHASE=true` and a Creem key, a new account sees a "Choose a pack to start" screen on every app page until it buys its first credit pack through Creem. The server also refuses edits until then. Emails in `PAYWALL_EXEMPT_EMAILS` skip the screen. This change also fixes where Creem sends buyers back: paid credits never arrived when no webhook was set up.

## Why

The Train Hack is judged on real sales through Creem, so the team wants every new account to pay before it can use the app. The packs are already live in Creem, so a paywall in front of them can sell today. A monthly membership would need new products and renewal handling.

Creem's `success_url` sent buyers to `/dashboard?checkout=…`, but only the billing panel (on `/account`) reads that and confirms the checkout with Creem. Without a webhook, which isn't set up for live yet, a paid pack stayed pending.

## What changed

- `lib/creem/paywall.ts` (new):
  - `purchaseRequired()`: on when `REQUIRE_PURCHASE=true` and Creem isn't in demo mode.
  - `needsPurchase(user)`: true until the account's ledger has a positive `purchase` entry, unless its email is in `PAYWALL_EXEMPT_EMAILS`.
  - `requirePurchase(user)`: throws 402.
- `lib/jobs/index.ts`: `submitEdit` calls `requirePurchase` first. That covers Studio edits, edits started from uploads, and MCP `edit_video`.
- `lib/creem/index.ts`:
  - `GET /api/billing` returns `needsPurchase`.
  - Creem's `success_url` is now `/account?checkout=<requestId>`.
- `components/paywall-gate.tsx` (new): inside the sign-in gate, it fetches billing and shows the packs (the existing `BillingPanel`) instead of the page while `needsPurchase` is true. After a payment, the panel confirms the checkout and refreshes, and the page appears.
- `components/page-shell.tsx`: wraps app pages in `PaywallGate`.
- `components/dashboard/billing-panel.tsx`: `needsPurchase` on the `Billing` type.
- `.env.example`: `REQUIRE_PURCHASE` and `PAYWALL_EXEMPT_EMAILS`.

## Fix: accounts with credits were locked out

After the deploy, signed-in accounts that still had credits saw "Choose a pack to start" on every page and couldn't edit. They had welcome credits from before the paywall, but no `purchase` entry in their ledger. `needsPurchase` now lets an account through when its balance is above 0 **or** it has bought a pack. New accounts start with 0 credits (`NEXT_PUBLIC_STARTING_CREDITS=0` in Vercel), so they still see the packs first.

## How to run and test

- `npm run typecheck` passes (also after the credits fix).
- The credits fix was not clicked through: after deploy, open the app with an old account that has credits and check the studio shows.
- Locally, with the live Creem key and `REQUIRE_PURCHASE=true`, Projects showed "Choose a pack to start" with the three packs (€5 / €12 / €25, 2 / 6 / 15 edits) and "Buy … with Creem". No purchase was made. The lock was switched off again in `.env.local` afterwards.
- **Not tested:**
  - A real purchase going through the gate and unlocking the app.
  - The 402 on an edit before purchase.
  - A buyer returning to `/account?checkout=…`.

  Test the first on Vercel with a real card, then refund it in Creem.

## Setup outside the repo

- **Vercel → Environment Variables (Production):**
  - `REQUIRE_PURCHASE=true`.
  - `PAYWALL_EXEMPT_EMAILS`: the team's and judges' emails, comma-separated.
  - Optionally `NEXT_PUBLIC_STARTING_CREDITS=0`, so the free welcome credits don't confuse buyers.

  Then redeploy.
- **Creem → payouts:** the store owner adds the team's bank account for payouts. Creem may also ask to finish "Tell us about your business". Customers never connect a bank account; they pay with a card or wallet on Creem's checkout.

## Decisions and trade-offs

- **Credits or a purchase open the app.** The balance comes from `store().getBalance`. A positive `purchase` entry is the same record the webhook and the read-back create. Refunded accounts keep access; that's acceptable for today. An account that never bought and has used up its free credits sees the packs again, which is intended.
- **The gate is a page wrapper.** The server only enforces edits. Keenable research and content gaps aren't blocked server-side.
- **Off by default**, so local demos and test mode don't change until Vercel sets the variable.
- **Exempt list by email**, so the team can demo without buying and refunding.

## Open issues and next steps

- Set up a live webhook in Creem (`/api/webhooks/creem`, `CREEM_WEBHOOK_SECRET`), so payments also confirm when a buyer closes the tab before returning.
- Decide on a monthly membership later, once margins are known.
- Optionally block other paid APIs (research, gaps) on the server before the first purchase.

## Notes for the next agent

- New paid server features should call `requirePurchase(user)` before spending credits or calling paid APIs.
