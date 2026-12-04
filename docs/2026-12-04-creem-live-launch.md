# Launch Creem live payments on Vercel: live key, live webhook, Production variables

- **Date:** 2026-12-04
- **Author:** Sangeeths
- **Written with:** Claude Code
- **Branch / PR:** `sangeeths/creem-live-launch`
- **Area:** Vercel Production settings, Creem store settings (no code changes)

## Summary

The Creem side of the launch is ready: the store "Polar Influencers" has a live API key and a live webhook pointing at the production site. The remaining step is in the Vercel project `atelier` (Rosalie's team): set the Production variables below, then redeploy. This doc is the checklist for that.

## Why

`docs/2026-12-04-creem-live-payments.md` made the code ready for live payments but left the launch steps open: no live webhook existed, and the Vercel Production variables still had to be checked. Sangeeths cannot open the `atelier` project on Vercel (it lives in Rosalie's team), so Rosalie needs to apply the variables.

## What changed

No code. Changes outside the repo:

- **Creem, live mode, store "Polar Influencers":**
  - Live API key "Atelier on Vercel" (full access) already existed. It was not regenerated.
  - New live webhook "Atelier on Vercel" (`wh_7I9LT7lcLAqukpvDlRAHFa`) → `https://atelier-chi-gules.vercel.app/api/webhooks/creem`, all 19 event types. The app acts on `checkout.completed` and `refund.created` and acknowledges the rest.

## How to run and test

**Rosalie: set these in Vercel → `atelier` → Settings → Environment Variables → Production.** Sangeeths will send you the two secret values privately.

| Variable | Value |
| --- | --- |
| `CREEM_API_KEY` | Live key "Atelier on Vercel" (`creem_…`, not `creem_test_…`). From Sangeeths. |
| `CREEM_WEBHOOK_SECRET` | **Replace** the current value with the new live webhook secret (`whsec_…`). From Sangeeths. |
| `APP_BASE_URL` | `https://atelier-chi-gules.vercel.app` (Creem sends buyers back here after paying) |
| `NEXT_PUBLIC_STARTING_CREDITS` | `10` (read at build time, so redeploy after setting it) |
| `DATA_MODE`, `AUTH_MODE`, `NEXT_PUBLIC_AUTH_MODE` | `firebase` (otherwise purchased credits do not survive between serverless requests) |

Remove from Production if present: `CREEM_DEMO_AUTHOR_STORE_ID` (unused since the marketplace was removed) and `CREEM_WALLET` (the Creem wallet is test-only).

Then **Deployments → latest Production deployment → Redeploy**.

**Test after the redeploy:**

1. Creem dashboard (Test mode off) → Settings → Webhooks → "Atelier on Vercel" → **Test-Event senden**. The delivery should show HTTP 2xx.
2. Sign up as a new user on the live site: the balance is 10 credits.
3. Account → buy the Starter pack (€5) with a real card. You return to the dashboard with 30 credits.
4. Refund the purchase in the Creem dashboard; the 20 credits are removed. Team purchases don't count as sales.

**Verified so far:**

- The production site answers HTTP 200.
- `POST /api/webhooks/creem` without a signature answers 401 "Invalid Creem signature.", so Production already has *a* `CREEM_WEBHOOK_SECRET` and a Creem key set. That secret is very likely the old test one, which is why it must be replaced.
- **Not verified:** which Creem key Production uses today, and any live webhook delivery or live purchase.

## Setup outside the repo

- Creem live key and webhook secret: ask Sangeeths privately. Never paste them into Git, PRs or group chats.
- Creem webhook `wh_7I9LT7lcLAqukpvDlRAHFa` in the live store, created by Sangeeths.
- Vercel Production variables as listed above (Rosalie has access to the project).

## Decisions and trade-offs

- **All event types on the webhook.** Unused events are acknowledged and ignored, so there is no need to tick boxes again if a future feature needs another event.
- **Reused the existing live API key** instead of creating a new one, so anything already using it keeps working.
- **No live discount code.** `ARCTIC25` is public in this repo; create live codes in the Creem dashboard if wanted.

## Open issues and next steps

- Rosalie: apply the variables and redeploy, then run the test above.
- The secrets were shared in a chat while setting this up. After the hackathon, regenerate the live API key and the webhook secret in Creem and update Vercel.
- Creem onboarding ("Geschäftsdaten hinzufügen", step 1 of 3) is still open. It is likely needed for payouts; the store owner has to fill it in.
- Archive the unused live "Arctic Cold Open" style product in Creem (the marketplace was removed).

## Notes for the next agent

- A 401 "Invalid Creem signature." from `/api/webhooks/creem` means a secret is set but doesn't match. A 503 "Creem webhooks are not configured." means no secret or no key.
- Even without a working webhook, payments confirm through the checkout read-back when the buyer returns to `/dashboard?checkout=…`, which is why `APP_BASE_URL` matters most.
