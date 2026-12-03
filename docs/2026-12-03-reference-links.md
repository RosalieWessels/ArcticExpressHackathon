# Style library and reference links (Instagram, TikTok, YouTube)

- **Date:** 2026-12-03
- **Author:** Oljen
- **Written with:** Claude Code
- **Branch / PR:** `oljen/reference-links` (merged with `main` after the Boat, marketplace and connector work)
- **Area:** `lib/library`, `lib/storage`, `app/api/library`, `app/api/references`, project page, MCP (also touches `lib/analysis`, `components/site-header.tsx`)

## Summary

Creators have a **style library** saved to their account: they paste Instagram, TikTok or YouTube links (or upload files) of videos whose editing they like, once. Every edit automatically includes their newest saved styles as references, so they never paste the same reels again. A project can still take one-off reference links. Links download in the background into `users/{uid}/references/`; the UI shows "Downloading…" until ready, or a reason if it failed. Claude's "learn a style" flow (MCP `analyze_media` → `save_style_profile`) can now analyze the saved library videos too, so the library feeds both our editor and a written style profile.

## Why

Creators mostly find the style they want on social media, not as files on their computer. Asking them to download a reel first and then upload it is too much friction, and re-adding the same references to every project is worse: the product should remember a creator's style.

## What changed

Style library (account level):

- `lib/library/index.ts` (new): list, add link, upload file, remove. Library items are ordinary reference assets whose `projectId` is the reserved `library:{uid}` (no project document), so they never show up in a project. Up to 30 items; `libraryReferencesForEdit` returns the 5 newest ready ones.
- `lib/jobs/index.ts`: `submitEdit` adds those library references to every edit unless `useStyleLibrary: false` (new optional field in `editInput`).
- `app/api/library` (new): `GET` list, `POST { url }` save a link (202), `POST /uploads { filename, contentType }` signed upload, `DELETE /:assetId`.
- `app/library/page.tsx`, `components/library/style-library.tsx` (new), nav link "Style library" in `components/site-header.tsx`.
- Project page: "Match my style library (N saved videos)" checkbox in the edit form, or a tip linking to the library when it is empty.
- MCP: `list_style_library` (now with each video's analysis status) and `save_style_reference` tools.
- Learn a style from the library: `analyzeInput.projectId` is optional and `assetIds` may include style library videos, alone or mixed with a project's videos in one batch (`lib/analysis/index.ts`). `get_analysis` accepts the creator's own library videos. The `create_reel` prompt now calls `list_style_library` and analyzes those references before saving a style profile.
- `lib/projects/store.ts`: `deleteAsset`. `lib/storage/index.ts`: `createAssetUpload`, `deleteMedia`. `VideoAsset.createdAt` (optional). `components/api.ts`: `api()` accepts 204 responses.

Link import (shared by the library and projects):

- `lib/storage/links.ts` (new): `addReferenceLink` saves a not-ready reference asset with `sourceUrl` and returns at once. A background import runs `yt-dlp` (no shell, URL after `--`, 200 MB cap, 3-minute timeout), uploads the MP4 to the creator's `references/` folder (Firebase Storage or demo memory), then marks the asset ready with the video's title and duration, or saves a friendly `error`.
- `app/api/references/route.ts` (new): `POST /api/references` `{ projectId, url }` → 202 with the asset.
- `lib/schemas.ts`: `referenceLinkInput` accepts only `https` links on instagram.com, tiktok.com, youtube.com or youtu.be.
- `types/index.ts`: `VideoAsset` gains optional `sourceUrl` and `error`.
- `lib/storage/index.ts`: `confirmUploaded` leaves link imports alone, so it can't overwrite their title.
- `lib/mcp/index.ts`: new `add_reference_link` tool for agents.
- `components/editor/project-editor.tsx`: "Add a style reference from a link" box, per-file status (Downloading… / Failed with reason), polling while a link imports. The client upload cap now matches Firebase Storage (2 GB).

## How to run and test

- Install the downloader once on the machine that runs the server. Homebrew can't build it on macOS 14 without Xcode, so use `python3 -m pip install -U yt-dlp` (`ffmpeg` is also needed to merge some formats).
- Open a project, paste a public reel link, and click **Add reference link**.
- Style library page: **Style library** in the top menu. On a project, leave "Match my style library" ticked when starting an edit.
- Verified by script in demo mode: empty library → upload a file into `users/{uid}/references/` → listed as ready → not shown in project assets → an edit with the library completes → remove (204) → removing again gives 404; links from other sites are rejected.
- Verified in the browser on real Firebase: the library page loads for a signed-in creator; the project link box rejects other sites and shows "install yt-dlp" when the downloader is missing. `npm run typecheck` passes.
- After merging `main`, verified in demo mode: a library file upload, a real public YouTube link downloaded by `yt-dlp` (title and 19 s duration saved), MCP `analyze_media` on library videos without a project (one batch charge), `get_analysis` ready with a contact sheet, `list_style_library` showing `ready` analysis, a project + library batch (library videos skipped as already analyzed), unknown IDs refused; the library, home and project pages load; an edit with the library starts.
- Not verified yet: a real Instagram download (likely needs `YT_DLP_COOKIES_FROM_BROWSER`), and that the worker receives the library URLs (the job envelope is not logged).

## Setup outside the repo

- `yt-dlp` on the server machine (`python3 -m pip install -U yt-dlp`, or `brew install yt-dlp` on a supported macOS). Override the binary with `YT_DLP_PATH`.
- Optional `YT_DLP_COOKIES_FROM_BROWSER` (for example `chrome`): lets yt-dlp reuse that browser's signed-in session, because Instagram often refuses anonymous downloads. Only set it on your own machine.

## Decisions and trade-offs

- Download on our server, not in the editing worker, so the `EditJob` contract stays the same: the worker still receives signed URLs, and references from links are indistinguishable from uploads.
- Background import with polling instead of waiting in the request, because a download can take tens of seconds.
- The library reuses the asset model with a reserved `library:{uid}` project ID rather than a new collection, so uploads, signed URLs, readiness and the worker contract all work unchanged.
- Only the 5 newest saved styles go into an edit, to keep jobs fast; creators curate by removing old ones.
- Only three sites are allowed, which keeps the downloader away from arbitrary URLs.

## Open issues and next steps

- Instagram often blocks anonymous downloads; expect some links to fail without `YT_DLP_COOKIES_FROM_BROWSER`.
- Downloading other people's public reels: Oljen decided this is fine for the hackathon demo (the style library needs reels creators like, not only their own posts). It may break the platforms' terms, so revisit it before any real launch. This replaces the "do not download other people's reels" line in `2026-12-03-agent-architecture-plan.md` for the demo.
- An import interrupted by a server restart stays "Downloading…" forever (it can be removed from the library page; project-level link imports have no delete button yet).
- Removing a library video leaves its stored analysis behind (harmless; it is keyed by the deleted asset ID).
- The editor gets library videos only as extra reference URLs. Rosalie's worker could weight them as the creator's "house style" (or extract a style profile once and cache it).
- A hosted deployment needs `yt-dlp` and `ffmpeg` installed in its image.

## Notes for the next agent

- The import runs in the Next.js process (like the mock editor), so it needs a long-running server, not serverless functions.
- Failed link assets stay in the project with `error` set so the creator sees why; they are never `ready`, so edits ignore them.
