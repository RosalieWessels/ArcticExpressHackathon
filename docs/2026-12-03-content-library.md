# Content library: reuse uploaded clips and B-roll across projects

- **Date:** 2026-12-03
- **Author:** Rosalie
- **Written with:** Claude Code
- **Branch / PR:** `rosalie/content-library`
- **Area:** `lib/content`, `lib/projects`, `lib/storage`, `lib/schemas`, `lib/mcp`, `/content` page, studio, app sidebar

## Summary

A new **Content library** page (`/content`, in the sidebar) shows every clip and B-roll the creator has uploaded to any project, each upload once, with a hover preview, its role and the projects it is used in. Creators can select clips there and start a new project with them, or open **Add from content library** in a project's studio to pull old clips into that project. Nothing is uploaded again: the project gets a new asset record that points at the same stored file.

## Why

Creators film B-roll once (desk shots, street scenes, product close-ups) and want it in many videos. Before this, every project needed a fresh upload of the same file.

## What changed

- `types/index.ts`: `VideoAsset.role` (`"clip" | "broll"`, footage only) and `VideoAsset.sourceAssetId` (set on a copy added from the library); new `FootageRole` and `ContentLibraryItem`.
- `lib/content/index.ts` (new): `listContentLibrary(user)` reads the footage of all the user's projects, groups records by `objectKey` (so copies collapse into the original), and returns the original, a signed preview URL and the projects that use it. Only ready footage; style references and outputs are excluded.
- `lib/projects/index.ts`: `addClipsToProject` copies asset records into a project (skips files already there), `setClipRole`, and `createProject` accepts `assetIds` and validates them **before** saving the project. A clip must be ready footage in one of the user's own projects; style-library items (`library:{uid}`) are refused.
- `lib/storage/index.ts`: `createAssetUpload` stores `role` for footage uploads.
- `lib/schemas.ts`: `footageRole`, `clipIds` (max 20), `addClipsInput`, `clipRoleInput`; `createProjectInput.assetIds` and `uploadInput.role` (both optional).
- Routes: `GET /api/content`, `PATCH /api/content/:assetId` `{"role"}`, `POST /api/projects/:projectId/clips` `{"assetIds"}`; `POST /api/projects` accepts `assetIds`.
- MCP (`lib/mcp/index.ts`): `list_content_library` and `add_clips_to_project`; `create_project` accepts `assetIds`.
- UI: `components/content/clip-grid.tsx` (selectable tiles, role filter), `content-library.tsx` (the page, with a "Start project" bar), `clip-picker.tsx` (studio dialog). `components/studio/*`: uploads send the role, "Use as B-roll" now also saves the role on the server, roles fall back to the server value (so imported B-roll lands under B-roll), and the bin has an **Add from content library** button. `components/app-shell.tsx`: sidebar entry.

## How to run and test

`npm run typecheck` passes. In demo mode (`APP_BASE_URL` must match the dev server's port, or signed upload URLs point at port 3000), verified with curl against `next dev`:
- footage uploads with `role` appear in `GET /api/content` with the right role;
- `POST /api/projects` with `assetIds` creates the project with ready copies carrying `sourceAssetId`; the library then lists each clip once with both projects;
- re-adding a clip already in the project returns `[]`; unknown IDs return 404 and create no project;
- a mock edit in the new project completes; signed preview URLs return the bytes;
- MCP `list_content_library` and `add_clips_to_project` work.
Screenshots in headless Chromium of `/content`, the studio and the picker showed no console errors. Not verified: Firebase/Firestore mode, and real video thumbnails (the headless browser cannot decode H.264, so tiles fell back to the film icon).

## Setup outside the repo

None. No Firestore index is needed: the library queries assets per project with the existing `projectId` equality query.

## Decisions and trade-offs

- **Shared bytes, new record.** A copy shares `objectKey` instead of copying the Storage object: instant and no extra storage. Per-project state (role, analysis by asset ID) stays separate. Safe today because only style-library items are ever deleted (`deleteMedia`), and those are never footage.
- **Listing via projects** rather than a new `ownerId` query on `assets`: no store or Firestore index changes, and ownership follows the projects. It is one query per project, which is fine at hackathon scale.
- **Importing never starts an edit**, even with `AUTO_EDIT_UPLOADS`, because the creator usually adds several clips and then writes direction.
- The library shows the **original's** role; each project's copy keeps its own role, set in the studio.

## Open issues and next steps

- If anyone adds deleting project footage, delete the Storage object only when no other asset shares its `objectKey`.
- Uploaded footage has no stored duration or thumbnail; tiles load video metadata in the browser. A worker-made poster frame would load faster for large libraries.
- Assets created before this change have no `role`; B-roll chosen earlier lives only in that browser's localStorage until the creator toggles it again.
- No search or sort beyond newest-first and the Clips / B-roll filter.

## Notes for the next agent

- Cross-area change: touches Oljen's `lib/projects`/`lib/storage`/routes, Christian's `components/` and pages, and Sangeeths' `lib/mcp`. Tell them before merging.
- `listContentLibrary` signs a URL per clip on every call (30-minute lifetime); the page does not refresh them.
- `MediaBin`/`Studio` use `roleOf(asset, meta)` from `components/studio/media.ts`; use it instead of reading `meta[id].role` directly.
