# Remove the style marketplace for launch

- **Date:** 2026-12-04
- **Author:** Sangeeths
- **Written with:** Claude Code
- **Branch / PR:** `feature/remove-style-marketplace`
- **Area:** `lib/creem`, `lib/projects`, `lib/jobs`, `lib/mcp`, Account, Creative profiles, sidebar and search, `scripts/creem-setup.ts`, README

## Summary

The style marketplace is gone. Creators can no longer buy, sell or unlock styles, and a project can only use its owner's own creative profiles. Credits, credit packs, the Creem wallet, checkout and refunds work as before.

## Why

The team is launching without the marketplace. It added a second payment flow (licenses, revenue splits, author payouts) that isn't needed for launch and couldn't be fully tested with real logins.

## What changed

- **Deleted:**
  - the `/marketplace` page
  - `components/marketplace/*` (marketplace, earnings, sell form and dialog)
  - `app/api/styles/*`
  - `lib/creem/styles.ts`
- **Navigation and pages:**
  - The "Style marketplace" entry is gone from the sidebar and the ⌘K search.
  - Account now shows Credits and Connect Claude only.
  - Creative profiles has no "Sell this style".
- **Billing panel:** the "Style unlocked" confirmation and the license key are gone. The marketplace refresh event is gone too, since nothing listens for it anymore.
- **`lib/creem/index.ts`:**
  - Checkouts are credit packs only.
  - Old records with `kind: "style"` (from before this change) are still recognised. If one is paid now, nothing is granted and a warning is logged so it can be refunded. A refund just marks it refunded.
- **`lib/jobs`:** edits no longer check style licenses, so the "This style is locked" error (402) is gone.
- **`lib/projects`:** projects only accept the owner's profiles. Before, any listed marketplace style was accepted.
- **`lib/mcp`:** the `list_styles` and `unlock_style` tools are removed, along with the locked-style hint in errors and the server instructions.
- **`lib/projects/store.ts`:** the seeded "Arctic Cold Open" demo style, the license methods (`saveStyleLicense`, `listStyleLicenses`) and `listListedProfiles` are removed.
- **`types/index.ts`:**
  - `StylePayout`, `StyleListing` and `StyleLicense` are removed.
  - `CreativeProfile.listing` and `authorName` are removed.
  - `CreditCheckout` loses `styleId` and `licenseKey`. `kind` keeps `"style"` for old records.
- **`scripts/creem-setup.ts`:** creates only the credit packs, plus the demo discount in test mode. It no longer creates the style product or the author split.
- **`.env.example`:** `CREEM_DEMO_AUTHOR_STORE_ID` is removed.
- **CSS:** the marketplace, earnings, sell and split badge styles are removed. `.inline-icon` stays, because Content gaps uses it.
- **README:** the marketplace is gone from the sponsor, features, tech stack and ownership sections.

## How to run and test

`npm run typecheck` passes. On a local dev server (demo login, memory data, Creem off):

- `/marketplace` and `/api/styles` return 404.
- `/account`, `/onboarding` and `/dashboard` return 200. `/api/billing` returns the balance.
- `/api/profiles` lists only the user's own profile.
- Creating a project with the old demo style (`arctic-cold-open`) returns 404 "Creative profile not found."
- An edit on the sample project is accepted (202).
- `lib/mcp/index.ts` registers 39 tools, none of them style tools. I didn't list them over the running endpoint, because it needs a connector key and the locally generated key was rejected. That's unrelated to this change.
- Not tested: Firestore data mode, and Creem test or live checkouts. The credit-pack path itself is unchanged.

## Setup outside the repo

Nothing new. These leftovers are harmless, and can be cleaned up whenever:

- **Firestore:** `profiles/arctic-cold-open` (owner `creator-mira`) and any `styleLicenses` documents. Nothing reads them anymore. A project that used a marketplace style still edits with it, because edits load the profile by ID.
- **Creem:** the style products (`Style license: …`) and their product splits in the test store, plus the live "Arctic Cold Open" product if `creem:setup` was run with a live key. Archive them in the Creem dashboard.
- **`CREEM_DEMO_AUTHOR_STORE_ID`:** can be removed from `.env.local` and Vercel. Nothing reads it.

## Decisions and trade-offs

- **Removed, not hidden.** Code left behind a hidden page would still be reachable through the API and the Claude tools, and it would keep a second payment flow alive. The removal is in git history if the marketplace comes back.
- **Old style checkouts are kept as a legacy kind** rather than dropped. Firestore may hold paid or pending ones, and the refund and fulfil paths must not crash on them or grant credits for them.
- **Old marketplace docs stay** as history; the newest doc for an area wins.

## Open issues and next steps

- Archive the style products and splits in Creem, and delete the Firestore leftovers, if you want a clean store.
- The unfinished styled-dropdown work (`Select` component) is in a git stash named "styled-selects". With the sell dialog gone, it would only change the Ideas dropdown.

## Notes for the next agent

- `CreditCheckout.kind` can still be `"style"` on old records. Don't treat it as a credit pack.
- Projects accept only the owner's creative profiles (`lib/projects/index.ts`).
