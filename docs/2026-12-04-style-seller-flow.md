# Selling a style: sample reel, fixed share, payout before sales

- **Date:** 2026-12-04
- **Author:** Sangeeths
- **Written with:** Claude Code
- **Branch / PR:** `feature/style-seller-flow`
- **Area:** `lib/creem/styles.ts`, `lib/creem/wallet.ts`, `app/api/styles/*`, `components/marketplace/*`, Creative profiles (`components/onboarding/profiles.tsx`), marketplace CSS in `app/styles/account.css`

## Summary

Creators can now sell a style from the marketplace page with a **Sell your style** button, as well as from Creative profiles. A seller picks one of their styles, a **sample reel** from their own videos, a price, and a payout email (prefilled with their account email). Atelier fixes the author share at 70%. Buyers watch the sample on the card, and they can only pay once the author's Creem payout is live, so no sale goes unpaid.

## Why

Before this, the seller side didn't work for real creators:

- A style could be listed with "Set up later" and bought with no Creem split, so 100% of the sale went to Atelier's store. Creem can't pay a split after the sale.
- Sellers had to know their Creem store ID (`sto_…`) and choose their own share (1–100%).
- Buyers paid for a paragraph of text without seeing what the style looks like.
- Selling was hidden under Creative profiles. The marketplace page only pointed to it.

## What changed

- **`lib/creem/styles.ts`:**
  - `authorSharePercent = 70`. `publishStyle` ignores any share a client sends.
  - `publishStyle` takes `{ price, payout, sampleAssetId }`. The payout is required. `assertSample` accepts only the seller's own finished edits (`kind: "output"` in a project they own) or their own style library uploads. Imported links (`sourceUrl`) and raw footage are refused.
  - `listSampleOptions(user)` lists those videos, newest first (up to 30).
  - `StyleView` has new fields:
    - `purchasable`
    - `sample` (a signed, expiring link; the seeded demo style uses `/demo/sample.mp4`)
    - `sampleAssetId` (sent only to the author)
    - `learned` (shot length, hook, captions and format, when the profile has a `StyleFingerprint`)
  - `createStyleCheckout` refreshes splits and returns 409 when the style isn't purchasable:
    - **Creem test or live mode:** the split must be `active`. A pending email invite blocks sales until it's accepted.
    - **Demo mode:** a configured payout is enough.
  - **Split status is sturdier**, because it now decides whether a style can be bought:
    - A failed Creem split lookup keeps the last good list and retries after 10 s. Before, it cleared the cache.
    - If the list has never loaded, the seeded demo style with `CREEM_DEMO_AUTHOR_STORE_ID` is treated as active, in test mode only. Live mode has no demo split (see the Creem live payments doc), so there the demo style stays unbuyable.
- **`lib/schemas.ts`:** `publishStyleInput` drops `sharePercent`, requires `sampleAssetId`, and requires a payout store ID or email.
- **`app/api/styles/sell-options` (new):** returns `{ samples, accountEmail, sharePercent, currency }` for the sell form.
- **`app/api/styles/[styleId]/publish`:** passes the sample reel along. The payout is no longer optional.
- **`types/index.ts`:** `StyleListing.sampleAssetId`.
- **`components/marketplace/sell-style-form.tsx` (new):** the one sell form, used in both places.
  - It has a sample reel select, the price, and a payout email.
  - "Already sell on Creem? Pay my store instead" reveals a store ID field.
  - A seller with no eligible videos sees links to Projects and the Style library instead.
- **`components/marketplace/sell-style-dialog.tsx` (new):** the **Sell your style** dialog on `/marketplace`. It lets the seller pick a style, or links to Creative profiles if they have none. After publishing, it reloads the marketplace through `billingUpdatedEvent`.
- **`components/marketplace/style-marketplace.tsx`:** cards show the sample video and a "Learned from N videos" block. When a style isn't purchasable, **Author payout pending** replaces the Unlock button.
- **`components/onboarding/profiles.tsx`:** uses the shared form. The share input and the "Set up later" option are gone.
- **`app/styles/account.css`:** cards are a flex column, so the video sits on top. New styles for the sample, the learned stats and the sell form. The old payout radio and two-column row rules are removed.
- **`lib/creem/wallet.ts`, `lib/creem/credits.ts`:** the Creem wallet customer uses the signed-in user's email instead of `<userId>@example.com`, so the wallet and checkout share one Creem customer. The demo user has no email and keeps the placeholder.

## How to run and test

`npm run typecheck` passes. These tests ran against a dev server on port 3100 with demo login and memory data.

**Creem off** (`CREEM_API_KEY=` and `CREEM_DEMO_AUTHOR_STORE_ID=` cleared in the command's environment):

- The demo style shows its sample, `purchasable: false`, and **Author payout pending** in Chrome. `POST /api/styles/arctic-cold-open/checkout` returns 409 with the author's name.
- Publishing is refused in these cases:
  - no sample: "Pick a sample reel from your own videos."
  - raw footage as the sample (`demo-footage`): 400
  - no payout: 400
- After a mock edit, the finished edit appears in `sell-options`.
- In Chrome: **Sell your style** → Field journal → that edit → €6 → payout email → **List in marketplace**.
  - The dialog showed "Listing saved."
  - The marketplace reloaded with a Field journal card showing the sample, "70% … Split invite pending" and "Your style".
  - Creative profiles shows "Listed for €6.00 · 70% to you" with the saved email, sample and price.
  - The console showed no errors.

**Creem test mode** (key from `.env.local`):

- The demo style reports `splitStatus: active` and `purchasable: true`. Its checkout returns a real `creem.io/test/checkout/prod_4ubaoTDTj…` URL.
- A style library upload (`My reel.mp4`) appears as a sample option.
- Publishing Field journal at €6 with the existing demo author store, with the request also sending `sharePercent: 100`, returned `sharePercent: 70`, `splitStatus: active` and `purchasable: true`. Same price, same recipient and same share, so it should reuse product `prod_1g3C7JnbHLOUC5reAQduwe` and split `split_5SUFbv6cVDRc4UC0P03G2F`. I didn't check that in the Creem dashboard.

**Not verified:**

- **Real login (`AUTH_MODE=firebase`).** `FIREBASE_CLIENT_EMAIL` and `FIREBASE_PRIVATE_KEY` are empty on this machine, so the server can't verify login tokens. So these are untested: a second user buying, the prefilled account email, and the wallet using real emails. Ask Oljen for the service-account key.
- **Email-invite payouts in Creem test mode.** I didn't publish with an email in test mode, because that would send a real Creem invite. In demo mode it shows as pending, as expected.
- **Mobile layout of the dialog.** Not checked.

**Found while testing, not caused by this change:**

- The Creem test API was slow (up to about 6 s) and sometimes timed out. `GET /api/billing` returned "The Creem credit wallet is not reachable right now" on unchanged `main` too.
- The demo user's Creem wallet is down to 1 credit, so edits in test mode fail until someone buys a pack.

## Setup outside the repo

- **Firebase Auth:** one test account, `atelier.seller.test@example.com`, was created in the team's project while testing real login. Its password is in the tester's git-ignored `.env.local` (`MARKETPLACE_TEST_*`). Delete the account if you don't want it.
- **Creem:** no new products or splits; Field journal reused the existing ones. Test checkout sessions for the demo style were opened but not paid.
- **Env vars:** none new.

## Decisions and trade-offs

- **A sample reel is required instead of a learned style.** The plan was to only list styles learned from the creator's videos, but style learning only exists through the Claude connector (`save_style_profile`), and web analysis is mock-only (`startAnalysis`). Requiring it would block every web seller. A sample from their own videos shows buyers the real thing. When a profile does have a fingerprint, the card shows it.
- **Only finished edits and own uploads count as samples.** Imported Instagram/TikTok links may be someone else's post. Raw footage doesn't show a style.
- **Pending email invites block sales in test mode.** We can't tell whether Creem pays a split whose recipient hasn't accepted, so the gate waits for `active`. Sellers with a Creem store are active immediately.
- **The share is fixed in code (70%).** Older listings keep their stored share until they're republished.
- **Listings without a sample** (made before this change) still show and can be bought. They show "No sample reel yet".

## Open issues and next steps

- Run the two-user test with real login once the Firebase admin key is available.
- Tell sellers when their invite is accepted. Today they have to reload and watch the badge change.
- Let creators learn a style from their videos in the web app, so the "Learned from" block shows for web-made styles too.
- The demo author sandbox store (`sto_IGGG2le27AweAijVBeMfU`) expires on 2026-12-10 unless claimed.
- Cross-area: `components/marketplace/*`, the profiles page and `account.css` are in Christian's UI area. Restyle freely; the API contract is `GET /api/styles/sell-options` plus the publish body above.

## Merge with Creem live payments (2026-12-04)

Oljen's PR #37 added a `live` Creem mode while this branch was open. When merging `main` in:

- The payout gate now requires an active split whenever a Creem key is set (`test` or `live`), not only in test mode. Without this, live mode would have fallen back to "a payout is configured" and could sell a style without a split.
- The demo-style fallback for an unloaded split list only applies in test mode.
- `createStyleCheckout` returns Creem's mode (`test` or `live`) from main, plus this branch's sample reel.
- Not tested in live mode; there's no live key on this machine.

## Notes for the next agent

- `isPurchasable` decides checkout. Don't bypass it in new buy paths (MCP `unlock_style` goes through `createStyleCheckout`, so it's covered).
- `splitStatus` reads the split cache filled by `refreshStyleSplits()`. Call it before anything that depends on status.
- Sample links are signed per request and expire. Don't store `sample.url`.
- `StyleView` is defined twice, on the server (`lib/creem/styles.ts`) and the client (`components/marketplace/style-marketplace.tsx`). Keep them in sync.
