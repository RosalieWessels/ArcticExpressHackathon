# Style references from Instagram, TikTok and YouTube links

- **Date:** 2026-12-03
- **Author:** Oljen
- **Written with:** Claude Code
- **Branch / PR:** `oljen/reference-links` (builds on `oljen/firebase-backend`)
- **Area:** `lib/storage`, `app/api/references`, project page (`components/editor/project-editor.tsx`), MCP

## Summary

Creators can paste an Instagram, TikTok or YouTube link to a video they like, and it becomes a style reference for their edits. The server downloads the video in the background into `users/{uid}/references/`, and the project page shows "Downloading…" until it is ready, or an error if it can't be fetched.

## Why

Creators mostly find the style they want on social media, not as files on their computer. Asking them to download a reel first and then upload it is too much friction.

## What changed

- `lib/storage/links.ts` (new): `addReferenceLink` saves a not-ready reference asset with `sourceUrl` and returns at once. A background import runs `yt-dlp` (no shell, URL after `--`, 200 MB cap, 3-minute timeout), uploads the MP4 to the creator's `references/` folder (Firebase Storage or demo memory), then marks the asset ready with the video's title and duration, or saves a friendly `error`.
- `app/api/references/route.ts` (new): `POST /api/references` `{ projectId, url }` → 202 with the asset.
- `lib/schemas.ts`: `referenceLinkInput` accepts only `https` links on instagram.com, tiktok.com, youtube.com or youtu.be.
- `types/index.ts`: `VideoAsset` gains optional `sourceUrl` and `error`.
- `lib/storage/index.ts`: `confirmUploaded` leaves link imports alone, so it can't overwrite their title.
- `lib/mcp/index.ts`: new `add_reference_link` tool for agents.
- `components/editor/project-editor.tsx`: "Add a style reference from a link" box, per-file status (Downloading… / Failed with reason), polling while a link imports. The client upload cap is now 1 GB to match Firebase Storage.

## How to run and test

- Install the downloader once on the machine that runs the server: `brew install yt-dlp` (`ffmpeg` is also needed to merge some formats).
- Open a project, paste a public reel link, and click **Add reference link**.
- Verified in the browser: links from other sites are rejected with a clear message; an Instagram-shaped link without yt-dlp installed shows "install yt-dlp" instead of breaking. `npm run typecheck` passes.
- Not verified yet: a real Instagram download (yt-dlp was not installed when this was written).

## Setup outside the repo

- `yt-dlp` on the server machine (`brew install yt-dlp`). Override the binary with `YT_DLP_PATH`.
- Optional `YT_DLP_COOKIES_FROM_BROWSER` (for example `chrome`): lets yt-dlp reuse that browser's signed-in session, because Instagram often refuses anonymous downloads. Only set it on your own machine.

## Decisions and trade-offs

- Download on our server, not in the editing worker, so the `EditJob` contract stays the same: the worker still receives signed URLs, and references from links are indistinguishable from uploads.
- Background import with polling instead of waiting in the request, because a download can take tens of seconds.
- Only three sites are allowed, which keeps the downloader away from arbitrary URLs.

## Open issues and next steps

- Instagram often blocks anonymous downloads; expect some links to fail without `YT_DLP_COOKIES_FROM_BROWSER`.
- Downloading other people's videos may break the platforms' terms. Keep it to personal style references, and use creator-approved media in the public demo.
- An import interrupted by a server restart stays "Downloading…" forever; there is no retry or delete button yet.
- A hosted deployment needs `yt-dlp` and `ffmpeg` installed in its image.

## Notes for the next agent

- The import runs in the Next.js process (like the mock editor), so it needs a long-running server, not serverless functions.
- Failed link assets stay in the project with `error` set so the creator sees why; they are never `ready`, so edits ignore them.
