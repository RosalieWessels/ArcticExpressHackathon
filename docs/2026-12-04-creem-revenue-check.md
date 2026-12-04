# Admin analytics: revenue read live from Creem, next to what Atelier recorded

- **Date:** 2026-12-04
- **Author:** Sangeeths
- **Written with:** Claude Code
- **Branch / PR:** `feature/creem-revenue`
- **Area:** `lib/creem/revenue.ts`, `/api/admin/creem-revenue`, admin analytics page

## Summary

The admin page (`/admin`) has a **Revenue in Creem** panel. It reads Creem's own transactions for the selected range and shows them next to the revenue Atelier recorded from its checkouts. A green check means they agree. A gold warning names the difference and its likely cause. Also fixes the admin page's tables, which lost their styling when the style marketplace CSS was removed.

## Why

Atelier only records a sale once it confirms the checkout, by webhook or by reading it back from Creem. The live webhook isn't set up yet, so a payment could reach Creem without reaching our numbers. Comparing the two shows that at a glance.

## What changed

- `lib/creem/revenue.ts` (new): `getCreemRevenue(from)`.
  - Pages through `GET /v1/transactions/search` (`page_number`, `page_size=50`, up to 40 pages) and filters by `created_at` (epoch ms), so it doesn't depend on Creem's sort order.
  - Skips transactions from the other Creem mode (`matchesCreemMode`).
  - Sums `amount_paid` (tax included), `tax_amount`, and `refunded_amount` per currency. A `chargeback` counts as fully refunded.
  - Cached for 60 seconds per mode and range.
  - Returns `available: false` with a reason in demo mode, for a rejected key, or when Creem can't be reached. It never throws.
- `app/api/admin/creem-revenue/route.ts` (new): admin only, `?range=7d|30d|90d|all`.
- `lib/admin/analytics.ts`: `rangeStart(range)` is exported, so the Creem read covers the same days as the rest of the page.
- `components/admin/admin-analytics.tsx`:
  - Loads Creem revenue separately, so a slow Creem never blocks the page, and shows the comparison panel.
  - Switched the tables to the page's own `admin-table` classes.
  - Funnel step reads "Bought a credit pack". Style licenses are mentioned only when there are some.
- `app/styles/admin.css` (new, imported in `globals.css`): the table styles. The page reused `.earnings-table` from account.css, which `42d28ef Remove the style marketplace for launch` deleted.

## How to run and test

- `npm run typecheck` passes.
- Probed `GET /v1/transactions/search` with the team's Creem **test** key, printing only status, field names and types. Response: `items` plus `pagination` (`total_records`, `total_pages`, `current_page`, `next_page`, `prev_page`). Items have `amount_paid`, `tax_amount`, `refunded_amount` (null when not refunded), `currency`, `type` (`payment`), `status`, `mode`, `created_at` (number).
- `getCreemRevenue` against the test store: 2 payments, 1 refunded, €9 net, for both the 7-day and all-time ranges. With no key it reports demo mode; with an invalid key it reports "Creem rejected the API key".
- `/admin` locally with the test key and empty demo data: the panel showed "Creem (test mode) €9 · Atelier recorded €0" and the "Creem has €9 more" warning. Tables were styled again. No console errors.
- **Not tested:** the live key on production. The read is the same, against `api.creem.io`.

## Setup outside the repo

None. It uses the existing `CREEM_API_KEY`.

## Decisions and trade-offs

- Creem's own numbers are only compared, never merged into ours. They can include sales of other products in the same Creem store, and they don't know about videos or credits.
- The compared figure is net of refunds, on both sides, tax included. Partial refunds in Creem count by `refunded_amount`. Atelier only marks whole checkouts refunded, so a partial refund shows as a difference.
- Creem's API reference page for transaction search isn't public. The path and parameters come from the SDK's `transactions.search` and a live probe of the test API.

## Open issues and next steps

- Past 2,000 transactions in a range the read stops and says so (`truncated`). Fine for now. Later, filter by date on Creem's side if they add it, or store a running total.
- A list of the transactions that don't match, to find a missed order quickly.

## Notes for the next agent

- The admin page owns its CSS in `app/styles/admin.css`. Don't point it at other pages' classes again.
