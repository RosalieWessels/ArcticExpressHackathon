# Editing studio: drag-and-drop clips, B-roll and references, prompt, live progress, versions

- **Date:** 2026-12-03
- **Author:** Christian
- **Written with:** Claude Code
- **Branch / PR:** `christian/editing-studio`
- **Area:** `components/studio/*`, `app/projects/[projectId]/page.tsx` (replaces `components/editor/project-editor.tsx`)

## Summary

The project page is now a dark editing studio. Creators drop several clips, B-roll and style references at once and watch each upload's progress, describe the video in a prompt (with quick-add chips, an optional script and Keenable research), follow the edit step by step, play each version, download it and ask for revisions. It uses only the existing API, so it works with the mock editor today and with Firebase and Boat once those are switched on.

## Why

The old project editor was a scaffold form: one file at a time, no progress, no B-roll, a bare progress bar. The demo needs the studio to feel like the product the homepage promises, and the agent architecture plan assigns the upload experience and project editor to Christian.

## What changed

- `components/studio/studio.tsx`: state and data. Loads the project (polls every second while a job runs), billing and the project's style. Uploads each file through `POST /api/uploads`, a signed PUT with progress, then `POST /api/uploads/:id/complete`. Starts edits and revisions through `POST /api/jobs`. Loads each finished version's URL from `GET /api/jobs/:id/video`.
- `components/studio/media-bin.tsx`: three drop zones (Clips, B-roll, Style references), each also a file picker, multiple files per drop. Rows show a thumbnail, duration, upload progress, processing state, and retry on failure. Clips can be moved between Clips and B-roll.
- `components/studio/media.ts`: content-type detection (`.mov` often has no browser type), `putWithProgress` (XMLHttpRequest, because `fetch` cannot report upload progress), `captureThumbnail` (a frame and the duration from the local file), and per-project role and thumbnail memory in `localStorage`.
- `components/studio/direction-panel.tsx`: prompt with chips that append instructions, collapsible script, Keenable research with sources that can be toggled before they're attached, style, cost and balance, and the Start or Queue revision button. The button is disabled with a reason when there is no clip, uploads are still running, or credits are short.
- `components/studio/monitor.tsx`: empty state, live step-by-step progress using the worker's statuses, failure state (credits returned), the finished video with Download and Revise, and a version strip.

## How to run and test

- `npm run dev`, open `http://localhost:3000/projects/arctic-field-notes`.
- End-to-end in headless Chrome (memory data, mock editor, demo auth): uploaded a clip, a B-roll file and a style reference; added two chips and typed text; found five Keenable sources; started the edit; the progress steps advanced; the version played; Revise switched the panel. The `POST /api/jobs` body named the B-roll and carried five sources. No console errors; no horizontal overflow at 390 px.
- `npm run typecheck` passes.
- Not tested: Firebase Storage uploads (CORS and the 1 GiB limit) and Boat dispatch. Both use the same endpoints, so they should work once `DATA_MODE=firebase` and `EDITOR_MODE=boat` are set.

## Setup outside the repo

None for the studio. For live uploads and edits see `docs/2026-12-03-firebase-backend.md` and `docs/2026-12-03-boat-upload-dispatch.md` (service account from Oljen, `BOAT_API_KEY` from Rosalie, a public HTTPS `APP_BASE_URL`).

## Decisions and trade-offs

- **B-roll travels in the brief.** The API only knows `footage` and `reference`, so B-roll uploads as footage and the studio appends "Main clips: … B-roll: … Use the B-roll as cutaways" to the instructions. A real field would be better (see open issues).
- **Thumbnails are captured in the browser** from the local file at upload time, because there is no endpoint that returns a playable URL for an input asset. Files the browser can't decode (some HEVC `.mov`) show an icon.
- **Uploads run one after another** per drop, which keeps progress readable and avoids saturating the connection.
- **Dark studio inside the light app** to match the hero window on the homepage and to keep footage the brightest thing on screen.

## Open issues and next steps

- **Oljen:** add a `role` (or `broll`) field to footage assets so B-roll survives across devices; today roles and thumbnails live in one browser's `localStorage`.
- **Rosalie:** Boat edits accept exactly one footage clip (`lib/editing/boat.ts`), so a studio project with several clips or B-roll is refused by Boat until the worker supports multi-clip edits. Style references are accepted but not used yet (since `068a951`, every Boat edit renders face-aware captions in the ground-truth style). The mock editor returns the sample test pattern regardless of the brief.
- An endpoint for input-asset preview URLs would allow thumbnails and a raw-versus-edit compare in the studio.
- Show `JobRecord.plan` (the `EditPlan`) next to the video once render mode produces real plans.
- No way to remove an uploaded clip yet (no delete endpoint).

## Notes for the next agent

- `Studio` is the only consumer of the upload and job endpoints in the UI. Keep `components/studio/media.ts` content types in step with `uploadInput` in `lib/schemas.ts`.
- With `AUTO_EDIT_UPLOADS=true` (default when `EDITOR_MODE=boat`), every footage upload starts an edit; the studio shows a notice and selects the new job.
- The page breaks out of `.shell` width with `left-1/2 -translate-x-1/2` so the window can be up to 92rem wide.
