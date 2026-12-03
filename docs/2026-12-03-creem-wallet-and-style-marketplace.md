# Creem wallet and style marketplace with revenue splits

- **Date:** 2026-12-03
- **Author:** Sangeeths
- **Written with:** Claude Code (coordinator plus two parallel subagents: marketplace backend and marketplace UI)
- **Branch / PR:** `feature/creem-payments`. PR #1 merged only the first commit; this work and its merge with Oljen's Firebase backend go in a follow-up PR.
- **Area:** `lib/creem/wallet.ts`, `lib/creem/credits.ts`, `lib/creem/styles.ts`, `lib/creem/index.ts`, `app/api/styles/*`, `lib/mcp`, `components/marketplace/*`, dashboard and profiles UI

## Summary

Creem now runs two things beyond checkout:

1. **The credit wallet.** With a test key, every user's production credits live in Creem's customer-credits API. Balances show live in the dashboard and in Creem under "Guthaben".
2. **A style marketplace.** Creators sell one-time licenses for their editing styles. Each style is a Creem product that issues a license key, with a **product split** that pays the author their share (70% by default) automatically.

Locked styles block edits with a 402 that tells people and agents how to unlock them.

## Why

Judges should see Creem as the billing engine, not just a checkout button. Moving credits into Creem also fixes "balances reset on restart." Revenue splits turn Creator Studio into a creator economy: styles become products, and their authors get paid.

## What changed

- **`lib/creem/wallet.ts`:**
  - Links each user to a Creem customer, by email, with `external_id` set to the user ID.
  - Gives each user a `production` credit account that starts with 40 credits.
  - Balance, credit, debit and reverse functions, each with an idempotency key.
  - Turns Creem's `insufficient_balance` into a 402.
- **`lib/creem/credits.ts`:** async credit functions:
  - `getCreditBalance`, `grantCredits(reference)`, `spendCredits(jobId)`, `restoreCredits(transactionId)`, `revokeCredits`.
  - They use the wallet in test mode and the in-memory ledger in demo mode.
  - The local ledger mirrors every Creem transaction (`creemTransactionId`) and records each one once, even when Creem replays an idempotent write.
- **`lib/creem/client.ts`:** `CreemApiError` now carries Creem's error `code` and message. The checkout schema reads `license_keys` and `order.tax_amount`.
- **`lib/creem/index.ts`:**
  - `startCreemCheckout` serves both credit packs and style licenses; `CreditCheckout.kind` is `credits` or `style`.
  - `fulfill` is async. It marks the checkout paid, then grants the credits or the license, and goes back to pending if the grant fails, so a retry can complete it.
  - A style refund revokes the license.
- **`lib/creem/styles.ts`** (subagent):
  - Marketplace views and the access check (`assertStyleAccess`).
  - `publishStyle`: creates the Creem product (external_id `creator-studio-style-<id>`, licenseKey feature), then creates or replaces the product split.
  - `createStyleCheckout`, `grantStyleLicense` (idempotent per checkout; stores the Creem license key and the estimated author share), `revokeStyleLicense`, and author earnings.
- **`app/api/styles/*`:**
  - `GET /api/styles`
  - `POST /api/styles/:id/checkout`
  - `POST /api/styles/:id/publish` with `{ price, sharePercent, payoutStoreId? | payoutEmail? }`
  - `GET /api/styles/earnings`
- **MCP:** new tools `list_styles` and `unlock_style`. When `edit_video` hits a locked style, the 402 tells the agent to call `unlock_style`.
- **`lib/jobs/index.ts`:**
  - Checks style access first, before the footage check.
  - The Creem debit is stored on the job as `creditTransactionId`, and a failed job reverses it.
  - `applyJobEvent` is async.
- **`lib/projects`:** projects may use any listed style; access is enforced at edit time. The seeded demo style is "Arctic Cold Open" by **Mira Lind, a fictional creator**, for €9 with a 70% share.
- **UI** (subagent):
  - `components/marketplace/style-marketplace.tsx`: cards, split status, unlock button, license key with a copy button.
  - `components/marketplace/earnings-panel.tsx`.
  - Billing panel: a "Synced with Creem wallet" badge, `cct_…` IDs, and "Style unlocked" confirmation with the key.
  - "Sell this style" form on the profiles page.
  - Locked styles show in the project form's style list but can't be selected.
- **`scripts/creem-setup.ts`:** also ensures the demo style product exists, and its split once `CREEM_DEMO_AUTHOR_STORE_ID` is set.

## Merge with the Firebase backend (2026-12-03)

PR #1 was merged into `main` before this work was pushed, and Oljen's Firebase backend (PR #2) landed after it. Both rewrote credits and storage, so `main` was merged into this branch by hand. Nothing changes for users; the wallet and marketplace now persist through Oljen's `Store`.

- **`lib/projects/store.ts`:** Oljen's async `Store` (memory and Firestore) is the base, extended for this work:
  - `CreditChange` takes optional `balanceAfter` (Creem's balance, stored instead of adding) and `creemTransactionId` (recorded once). In Firestore a mirrored ledger entry uses the Creem transaction ID as its document ID, so a replayed Creem write is recorded once inside the transaction.
  - New methods: `setBalance` (cache the Creem balance), `listListedProfiles`, `saveStyleLicense`, `listStyleLicenses({ userId?, profileId?, checkoutRequestId? })`, `getWallet` and `saveWallet`.
  - New Firestore data: `styleLicenses/{id}` and `users/{uid}.creemWallet`. Listed profiles are found with `where("listing.publishedAt", ">", "")`.
  - The demo listed style ("Arctic Cold Open" by the fictional Mira Lind) is seeded in memory on first use, and in Firestore once per process when it's missing.
- **`lib/creem/credits.ts`:** the wallet logic from this branch, writing through `store().recordCredits`. Without a Creem key, spending keeps Oljen's transactional balance check (`requireFunds`).
- **`lib/creem/index.ts`:** Oljen's transactional `fulfill` and `applyRefund` (the status changes inside `updateCheckout`), plus this branch's style licenses, `taxAmount`, and the return to pending when a grant fails.
- **`lib/creem/styles.ts`:** async now. `listStyles`, `listStyleEarnings`, `hasStyleAccess`, `assertStyleAccess` and `revokeStyleLicense` return promises; `app/api/styles` and `app/api/styles/earnings` await them.
- **`lib/jobs/index.ts`:** Oljen's transactional job updates. The Creem debit ID is passed to `restoreCredits` when dispatch or saving fails, and when a job fails.
- **`lib/creem/wallet.ts`:** wallet links live in the store, and the Creem account's starting balance uses `startingCredits` from `lib/config.ts`.

Tested after the merge (production build on port 3100, demo auth):

- `npm run typecheck` and `npm run build` pass.
- **Memory data, Creem demo mode:** balance 40; the listed style is locked; a project can use it; an edit returns 402 with the unlock hint; unlocking works; the edit runs to `completed` and the video URL is signed; the balance goes 40 → 35, with the ledger showing welcome and edit; a demo pack adds 20; earnings respond.
- **Memory data, Creem test mode (real Creem API):** the balance comes from the Creem wallet; an edit debited 5 in Creem (`cct_6TdvBfOanejuKMK3XZGFBa`) and the ledger mirrors it with that ID; credit-pack and style checkouts return real Creem checkout URLs, and the checkout reads back as pending; the MCP `tools/list` call returns all 16 tools, and `get_billing_history`, `list_styles` and `request_credits` work.
- **Not tested: Firestore mode.** `FIREBASE_CLIENT_EMAIL` and `FIREBASE_PRIVATE_KEY` are empty on this machine (ask Oljen for the service-account key), so the new Firestore methods and the `listing.publishedAt` query have not run against Firestore.
- Gotcha found while testing: Creem rejects a checkout whose `success_url` uses `127.0.0.1` (400). Keep `APP_BASE_URL` on `localhost` or a public URL.

## How to run and test

- `npm run typecheck` passes.
- **Live in Creem test mode, through the running app:**
  - The balance was read from Creem: 40.
  - An edit debited 5 credits in Creem (`cct_3Qq8…`), and the balance became 35.
  - A locked style returns 402 with the unlock hint; through MCP the agent is told to call `unlock_style`.
  - Creating a style checkout returned a real Creem checkout URL for `prod_4ubaoTDTjpeO84adSnDpc`.
- **Live wallet script against Creem:**
  - Spend, then reverse the debit.
  - Overdrawing is refused with 402.
  - The same order credited twice counts once.
  - A refund larger than the balance is capped, with the shortfall recorded.
- **Faked-Creem test script** (scratchpad, not in the repo): the earlier pack, webhook and refund cases, plus the style flow: locked → checkout → paid webhook with license key → unlocked once with no credits → 409 on a second purchase → a refund revokes access.
- **Split:** `npm run creem:setup` created split `split_4Z0Th0iZwe25ymyEKcDM2c` (70% of the style product to the demo author store). `GET /api/styles` reports `splitStatus: "active"`.
- **In Chrome:** the dashboard renders the marketplace and the "Synced with Creem wallet" badge without console errors. "Unlock for €9.00" opens Creem's hosted checkout for `prod_4ubaoTDTjpeO84adSnDpc` with the right price and description.
- **A paid style purchase, end to end** (test card typed by a person; a password manager extension blocks automated input in the card field):
  - Creem recorded €9.00 paid with €1.56 VAT (order `ord_5zN4kjEfM6uEwo5Mt4LuEs`).
  - The webhook reached the app through the tunnel; Creem shows a 0% error rate for the endpoint.
  - The dashboard showed "Style unlocked." with the Creem license key, `GET /api/styles` reports the style as unlocked, and the credit balance did not change.
  - SplitsHub shows the split active, with $7.05 split revenue and **$4.93 paid to the author store** (70%).
- **Earnings estimate:** it now gives €4.59 for that sale, against $4.93 paid by Creem (an implied rate of about 1.07 USD per EUR; the rate Creem used isn't exposed). The old formula gave €5.10.
- **Publishing a new style live, through "Sell this style" in Chrome:** the "Field journal" profile listed at €6.00 with a 70% share, paid to the demo author store.
  - Creem now has product `prod_1g3C7JnbHLOUC5reAQduwe` ("Style license: Field journal", €6.00, one-time, license key) and split `split_5SUFbv6cVDRc4UC0P03G2F` (enabled, 70% to `sto_IGGG2le27AweAijVBeMfU`).
  - The profile shows "Listed for €6.00 · 70% to you" and "Split live in Creem"; `GET /api/styles` reports it active, with the demo user as author.
  - Saving again with no changes kept one product and one split with the same IDs.
  - Fixed: after a save, the form's payout field came back empty, so the next "Update listing" was blocked until the store ID was retyped. The form now fills it from the publish result, and the client `StyleView` type includes `payout`.
- **Not verified yet:** a second user buying a newly published style. Only one dev user exists until Firebase Auth is wired up.

## Setup outside the repo

- **Creem test store `sto_5RoIn2A04ThLCVorIQg3oq`:**
  - Demo-user customer `cust_2NqxWrzaKc0N6BiYktwPVC` (`demo-creator@example.com`, external_id `demo-creator`).
  - Credit account `cca_6pN8pBBuxjCcUUmhlGMgFk` ("production").
  - Style product `prod_4ubaoTDTjpeO84adSnDpc` ("Style license: Arctic Cold Open", €9, license key).
- **Split recipient: a Creem sandbox store, `sto_IGGG2le27AweAijVBeMfU`, stands in for Mira's store.**
  - A split can't pay its own store; Creem returns 400 "A split cannot pay out to its own store."
  - The sandbox was made with `POST https://test-api.creem.io/v1/sandboxes` (no API key). It **expires on 2026-12-10** unless someone claims it at creem.io/claim. Ask Sangeeths for its claim token; it is not in the repo.
  - `.env.local` sets `CREEM_DEMO_AUTHOR_STORE_ID` to it. Each teammate sets the same value; the store ID is not a secret.
  - To use a different store, delete split `split_4Z0Th0iZwe25ymyEKcDM2c` in Creem, change the variable and rerun `npm run creem:setup`. Publishing with a payout email also works; that split stays pending until the invitee accepts.
- **New env vars:**
  - `CREEM_WALLET` (`off` keeps credits in the app).
  - `CREEM_DEMO_AUTHOR_STORE_ID`.

## Decisions and trade-offs

- **The app credits the wallet through the API**, keyed by the order ID, rather than Creem's product `customerCredits` feature. Auto-granting alongside our webhook risks double credits, and its refund behaviour isn't documented.
- **No auto top-up:** card-on-file charges need Creem support to enable them.
- **Refunds never make a balance negative**, because Creem forbids it. The shortfall is noted in the ledger.
- **Split payouts don't appear in Creem's API or webhook payloads.** Author earnings are therefore an **estimate**, following Creem's fee docs:
  - Net = paid − tax − Creem's platform fee (3.9% + 40 cents, charged on the total including tax).
  - Author share = net × 0.98 (the 2% split fee) × share.
  - Earnings are recomputed from each license's stored payment, so a fee-model change also corrects older sales.
  - Creem's SplitsHub shows amounts in USD, so it will differ from the estimate by the exchange rate. Real payouts show in the Creem dashboard.
- **Republishing with a changed share or recipient deletes and recreates the split**, because Creem has no split update endpoint. A changed price creates a new product with the same external_id.

## Open issues and next steps

- Claim or replace the sandbox author store before 2026-12-10, or the split loses its recipient.
- Wallet links, listings and licenses persist in Firestore when `DATA_MODE=firebase`, but that path is untested (see the merge section). With memory data they are still lost on restart.
- The wallet's customer email is a placeholder (`<userId>@example.com`) until Firebase Auth gives real emails.
- Optional: validate license keys through `/v1/licenses/activate` when a style is first used.

## Notes for the next agent

- `getCreditBalance`, `getBilling`, `applyJobEvent` and the credit functions are **async** now.
- Creem errors come in two shapes: `{ trace_id, message }`, and `{ error: { code, message, request_id } }` for credits. `CreemApiError.code` and `.detail` hold them.
- `listStyles` and `listStyleEarnings` are async. Call `await refreshStyleSplits()` first; it caches Creem's split list for 60 seconds.
- All persistence goes through `store()` in `lib/projects/store.ts`. Add a method to the `Store` interface (memory and Firestore) instead of reaching into state.
- Creem customer-credits amounts are strings (`"5"`), and every write needs an `idempotency_key`. Keys used here: `purchase:<orderId>`, `edit:<jobId>`, `refund:<refundId>`.
- If `/dashboard` throws a hydration error and the marketplace is missing, check for a stale service worker on `localhost:3000`. Another local app (Serwist PWA) had registered one that served old JavaScript. Unregister it in DevTools → Application → Service workers and clear site data.
- Don't use the bucket name `generation`; it's reserved for Creem's moderation flow.
