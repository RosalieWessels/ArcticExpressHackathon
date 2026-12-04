# Admin analytics: videos made, successful edits, sales and credits

- **Date:** 2026-12-04
- **Author:** Sangeeths
- **Written with:** Claude Code
- **Branch / PR:** `feature/admin-analytics`
- **Area:** `lib/admin`, `lib/projects/store.ts`, `/admin` page, sidebar

## Summary

Admins get an **Analytics** page at `/admin`. It shows, platform-wide and for 7, 30 or 90 days or all time: how many videos creators made, the share of edits that succeeded, revenue from credit packs and style licenses, where credits went, a signup-to-purchase funnel, top creators, and the latest edits and checkouts. Only accounts listed in `ADMIN_EMAILS` or `ADMIN_USER_IDS` can open it.

## Why

We had no view across all creators: nobody could answer "how many videos did people make?", "how many edits worked?" or "how much did we sell?" without reading Firestore by hand.

## What changed

- `lib/projects/store.ts`: new `Store.adminSnapshot()`, implemented for memory and Firestore. It reads users, projects, jobs, checkouts and every ledger entry, keeping only the fields the numbers need: no media, plans, callback hashes or license keys. Firestore uses field masks (`select`) and a `collectionGroup("ledger")` read. The memory store now also records each user's name, email and signup time (`people`), because the old `users` set had only IDs.
- `lib/admin/analytics.ts`: pure `buildAnalytics(snapshot, range)`. It computes:
  - **Videos made:** completed jobs, including revisions. **Successful edits:** completed / (completed + failed). Jobs still running count toward neither.
  - **Revenue:** paid and refunded checkouts, kept per currency and never summed across currencies. The headline is net of refunds. Tax, abandoned checkouts and checkout conversion are listed separately.
  - **Credits:** welcome, bought, spent (edit debits minus credits returned for failed jobs), refunded, and the total of every current balance.
  - **Funnel:** of the accounts that joined in the range, how many started an edit, got a finished video, and bought something.
  - **Daily series:** finished and failed videos per day (counted on the day they finished), revenue in the main currency, and signups.
- `lib/admin/index.ts`: `isAdmin`, `requireAdmin` (returns 404 to non-admins so the page isn't advertised) and `getAdminAnalytics`.
- `app/api/admin/analytics/route.ts`: `GET ?range=7d|30d|90d|all`, admin only. `app/api/admin/access/route.ts` tells the sidebar whether to show the link.
- `app/admin/page.tsx` and `components/admin/admin-analytics.tsx`: the page. It has stat tiles, two daily bar charts with hover tooltips and a "Show as table" view, the funnel, credit totals, pack sales, top creators, and the latest edits and checkouts. It reuses `.panel` and `.earnings-table` from the account styles.
- `components/app-shell.tsx`: an **Admin → Analytics** sidebar section, shown only when `/api/admin/access` says so. This is Christian's area; the change is a small, isolated addition.

## How to run and test

- `npm run typecheck` passes.
- Ran `buildAnalytics` on a hand-built snapshot (3 users, 4 jobs including a revision, a failure and a running job, 1 paid and 1 pending checkout, credit ledger entries). Checked success rate, credits spent net of restores, range filtering, funnel, daily buckets and top creators for the 7d, 30d and all ranges.
- Checked `isAdmin` with `AUTH_MODE=firebase`: listed emails match without regard to case or spaces, listed UIDs match, other users are refused, and nobody is admin when the lists are empty.
- Rebased onto `main` after the style marketplace was removed and brand leads were added: dropped `styleId` from the snapshot, kept the brand-lead store methods. Typecheck and the snapshot check pass on top of `main`.
- Ran the app in mock mode on a spare port (before the rebase). Bought a demo pack, ran a mock edit, then checked `/api/admin/analytics` (the numbers, and a 400 for a bad range) and the `/admin` page in Chrome: chart tooltip, tables, sidebar link, and no console errors.
- **Not tested:** the Firestore implementation against a real project. The `select` field masks and the `collectionGroup("ledger")` read type-check but were not run against Firestore. Also not tried: the sign-in flow as a non-admin in the browser.

## Setup outside the repo

- `ADMIN_EMAILS`: comma-separated admin emails. `ADMIN_USER_IDS`: optional Firebase UIDs. Set them in Vercel or `.env.local`. With `AUTH_MODE=demo`, the demo creator is always admin.
- No Firestore index is needed: the reads are unfiltered collection and collection-group scans.

## Decisions and trade-offs

- **Computed on request from a full snapshot**, not from stored counters. It is always correct and needs no migrations or backfill, which suits hackathon data. The cost grows with the number of jobs and ledger entries (see open issues).
- **Allowlist by env var** rather than Firebase custom claims, so no admin script or console step is needed.
- **Revenue comes from checkouts; "bought credits" comes from the ledger.** Demo-mode packs grant credits with no checkout, so they count as purchases but add no revenue. The page says so in its footnote.
- Money is never added across currencies. The daily revenue chart uses whichever currency brought in the most.

## Open issues and next steps

- Past a few thousand jobs or ledger entries, replace the full scans with counters updated in `recordCredits`, `applyJobEvent` and the checkout handlers, or with a daily rollup document.
- The order history comes from our `checkouts` records. If a payment is changed only in the Creem dashboard, it won't show here.
- Possible additions: CSV export, per-feature usage (suggestions, analyses, content gaps), and Boat compute cost per video.

## Notes for the next agent

- The client imports only types from `lib/admin/analytics.ts` (`import type`). Keep it that way, because that module imports the credit-pack catalog.
- A job's status lives at `JobRecord.event.status`. The snapshot flattens it to `status`.
- A new credit-ledger kind must be added to the `credits` sums in `buildAnalytics`, or it won't be counted.
