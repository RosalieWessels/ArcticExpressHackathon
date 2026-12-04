# Admins skip pay-to-start, and Connect Claude stays on Account behind it

- **Date:** 2026-12-04
- **Author:** Sangeeths
- **Written with:** Claude Code
- **Branch / PR:** `feature/admin-paywall-bypass`
- **Area:** `lib/admin`, `lib/creem/paywall.ts`, `components/paywall-gate.tsx` (Oljen / Christian)

## Summary

Accounts listed in `ADMIN_EMAILS` or `ADMIN_USER_IDS` no longer see "Choose a pack to start", so admins reach `/admin` and the rest of the app without paying or a second list. While the pay-to-start screen is up, `/account` now shows the **Connect Claude** panel under the packs, so a new creator can set up the MCP connector before buying.

## Why

On production, the team's own accounts saw only the packs on every page. That hid the admin analytics page and the Connect Claude section (where the MCP connector key and setup live) behind a purchase.

## What changed

- `lib/admin/access.ts` (new): `listedAdmin(user)` (env lists only) and `isAdmin(user)` (also the demo creator when `AUTH_MODE=demo`). It has no store or Firebase imports, so the paywall can import it cheaply. `lib/admin/index.ts` re-exports both.
- `lib/creem/paywall.ts`: `exempt()` now returns true for a listed admin, as well as for `PAYWALL_EXEMPT_EMAILS`. The server's 402 on edits follows the same rule.
- `components/paywall-gate.tsx`: on `/account`, renders `<ConnectClaude />` under the billing panel while a purchase is still needed. Other pages still show only the packs.

## How to run and test

- `npm run typecheck` passes.
- `needsPurchase` with `REQUIRE_PURCHASE=true` and a Creem test key:
  - Admin by email (any case): false.
  - Admin by UID: false.
  - `PAYWALL_EXEMPT_EMAILS` entry: false.
  - Other creator: true.
  - Demo creator with `AUTH_MODE=demo`: true, so the paywall can still be tested locally.
- Local dev with the paywall on, using a placeholder `creem_test_` key and the wallet off: `/account` showed "Choose a pack to start" with Connect Claude below (server URL, key creation, setup steps). `/projects` showed only the packs. No console errors.
- **Not tested:** on Vercel with a real admin email. Set `ADMIN_EMAILS` and redeploy, then check `/admin`.

## Setup outside the repo

- Vercel: `ADMIN_EMAILS` (team sign-in emails), then redeploy. Admins no longer need to be in `PAYWALL_EXEMPT_EMAILS` too; that list stays for judges and other non-admins.

## Decisions and trade-offs

- The paywall uses `listedAdmin`, not `isAdmin`, so the local demo creator (an admin in demo auth) still hits the paywall when someone tests it locally.
- Only `/account` shows Connect Claude behind the paywall. Other pages keep the plain pay screen. The connector can't edit before a purchase anyway: `submitEdit` still returns 402.

## Open issues and next steps

- Research and content-gap tools over MCP stay usable before a purchase, as they were before this change (server-side the paywall only blocks edits).

## Notes for the next agent

- Import `@/lib/admin/access`, not `@/lib/admin`, from low-level modules. The index pulls in the store and the analytics.
