# Style marketplace: its own page and a sidebar link

- **Date:** 2026-12-03
- **Author:** Sangeeths
- **Written with:** Claude Code
- **Branch / PR:** `feature/marketplace-sidebar`
- **Area:** App sidebar (`components/app-shell.tsx`), command palette, new `/marketplace` page

## Summary

The style marketplace, where creators unlock other creators' editing styles, now has its own page at `/marketplace` and a **Style marketplace** link in the sidebar under Library. Search (⌘K) opens the same page. The marketplace stays on the Account page too.

## Why

Creators couldn't find the marketplace. It lived only in a section of the Account page, and the sidebar had no entry for it. A sidebar link to `/account#marketplace` didn't work: the Account page opened at the top on Credits and didn't scroll to the marketplace section. The billing panel loads after the page mounts and pushes the sections below it down.

## What changed

- `app/marketplace/page.tsx`: a new app page that renders the shared `PageHeader`, `StyleMarketplace` and `EarningsPanel`. `PageShell` already wraps every non-home route in the sidebar and the sign-in gate, so the page needs no wrapper.
- `components/app-shell.tsx`: a **Style marketplace** entry (`Store` icon) under the Library section, after Style library. It has no `G` shortcut.
- `components/command-palette.tsx`: the "Style marketplace" search result opens `/marketplace` instead of `/account#marketplace`.

## How to run and test

- Ran `npm run typecheck`.
- In the mock demo (`MOCK_MODE=true`) at `http://localhost:3100`, I clicked **Style marketplace** in the sidebar from the Style library page. It opened `/marketplace`, highlighted the sidebar link, and listed the seeded "Arctic Cold Open" style with its **Unlock for €9.00** button. The browser console showed no errors.
- The Earnings panel is hidden until the signed-in creator has listed a style (`EarningsPanel` returns `null` for an empty list), so it doesn't appear in the demo.
- I didn't click **Unlock**, so the Creem checkout from this page is untested. It uses the same `StyleMarketplace` component as the Account page.
- I didn't check the mobile top bar separately. It's built from the same section list, so the link appears there too.

## Setup outside the repo

None.

## Decisions and trade-offs

- I chose a dedicated page over fixing hash scrolling on the Account page. A page gets an active sidebar state, gives people a URL to share, and avoids layout shifts on Account.
- I kept the marketplace on the Account page, so its in-page navigation and existing `/account#marketplace` links still work.
- I added no `G` shortcut, because every `G` shortcut needs a matching entry in the command palette's page list and no letter was free that reads well (`G M` could be added later).

## Open issues and next steps

- Selling a style is still done from **Creative profiles** (`/onboarding`, "Sell this style"). The marketplace page mentions this in its description but doesn't link to it.
- Unrelated issue found while testing the style library: if a file upload fails partway, its entry stays at "Downloading…" and the page polls `/api/library` every 1.5 s indefinitely. In `components/library/style-library.tsx`, `isImporting` treats any not-ready asset as importing. It should only count link imports (`sourceUrl`), and a failed upload should remove the placeholder.

## Notes for the next agent

The sidebar is in Christian's area. New app pages only need an `app/<route>/page.tsx`. `PageShell` adds the sidebar and sign-in gate. Local style-library uploads and mock edits need `APP_BASE_URL` set to the port the dev server actually runs on. Saving style links needs `yt-dlp` on the server.
