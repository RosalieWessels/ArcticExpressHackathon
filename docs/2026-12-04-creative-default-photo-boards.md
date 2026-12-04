# Claude Code creative edits by default, a planner fallback for rejected schemas, and photo boards

- **Date:** 2026-12-04
- **Author:** Rosalie
- **Written with:** Claude Code
- **Branch / PR:** pushed straight to `main` at the user's request
- **Area:** Boat planner choice (`lib/editing/boat.ts`, `.env.example`), API planner (`worker/reference-preview.ts`), Claude Code creative edit (`worker/creative-edit.ts`, `worker/photo-cli.ts`, `worker/skills/creative-edit.md`, `worker/skills/motion-kit.js`), photo search (`worker/pictures.ts`), reference analysis (`worker/overlay-timeline.ts`, `worker/reference-task.ts`)

## Summary

Some edits stopped because Anthropic refused the API planner's JSON schema as too complex to compile. Three changes:
- **Fallback:** the planner now retries such a 400 without the compiled grammar, with the schema in the prompt instead.
- **Default planner:** Claude Code's creative edit (`claude-code`) is now the default when `BOAT_EDIT_PLANNER` is unset.
- **Card boards and big captions:** creative mode can now build boards of photos, charts and diagrams that build up above the head, and two-tier emphasis captions. These are like the creator's reference: four white cards in a 2×2 grid, with "THOSE 30 DAYS" big and yellow under small white lead-in lines.

## Why

- **The default planner:** without `BOAT_EDIT_PLANNER` set, edits used the API planner. Its schema has grown (graphics, layers, poses, `pictureStyle`, reference analysis) until the API refused to compile it for some requests.
- **The fallback path:** creative edits that failed fell back to the same planner and the same error.
- **The look:** the planned renderer can show only one photo at a time and only one caption size. Even references full of photo collages and emphasis captions could not be copied.

## What changed

- **`lib/editing/boat.ts`:** `boatPlanner()` defaults to `claude-code`. Set `BOAT_EDIT_PLANNER=api` to use the single-request planner. `.env.example` is updated.
- **`worker/reference-preview.ts` `requestStyle`:**
  - On a 400, it logs the API's error text and retries once with no `output_config.format`. The schema is then appended to the system prompt, with "reply with one JSON object".
  - It takes the outermost `{…}` from the reply.
  - `cleanPlan` validates every field, as before.
  - Other failures now log the API's error text too.
  - `requestStyle` is exported, for tests.
- **`worker/pictures.ts`:**
  - `searchPhotos(query, {limit, loose, used})` replaces the private `findPhoto` logic. Planned edits still use strict matching (all terms in the title, bitmaps only).
  - Loose matching needs one term and includes SVG drawings, which Commons serves as PNG thumbnails.
  - The license filter stays at public domain and CC0.
  - `downloadPicture` and `userAgent` are exported.
- **`worker/photo-cli.ts` (new), run as `bin/photo "<query>" [count]` in Claude Code's workspace:** it downloads up to 8 candidates into `photos/` as PNGs, then lists each one's size, license and title.
- **`worker/skills/motion-kit.js`:**
  - `card(src, t, end, {x, y, w, h, border, color, radius, shadow, rotate, fit})`: a framed image that pops in, drifts and pops out. Use `fit: "contain"` for charts and diagrams.
  - `board(items, end, {x, y, w, h, layout: "grid" | "row" | "stack", gap, overlap, …})`: 2–4 cards that each appear on their own time.
- **`worker/skills/creative-edit.md`:**
  - Measure caption hierarchy and photo boards in the references.
  - A new "Patterns to copy" section covers photo and diagram boards (use `bin/photo`, look at every candidate, show charts whole, draw in SVG when nothing fits) and two-tier captions.
- **`worker/creative-edit.ts`:** writes `bin/photo` and lists it in `EDIT.md`'s tools.
- **`worker/overlay-timeline.ts`:**
  - The analysis prompt now asks what each overlay shows (photo, chart, diagram…).
  - When several cards form one board, it logs each card and notes the board in `look`.
  - `referenceAnalysisVersion` is now 3, so saved references are re-measured with this prompt.

## How to run and test

- `npm run typecheck` and `npm run build` pass, and every worker import is shipped.
- **Fallback:** tested with a mocked `fetch`. The first call has `output_config.format`, and the mock returns 400 "Schema is too complex for compilation." The retry has no format and has the schema at the end of the system prompt. A reply wrapped in prose and a code fence parses to the plan.
- **`bin/photo` against live Commons:**
  - "linear regression" gave 3 CC0 or public-domain plots;
  - "3d surface plot" gave 2;
  - "neural network diagram" and "object detection" found nothing under public domain or CC0. The brief tells Claude Code to draw those in SVG.
- **Rendering:** `MotionKit.board` was rendered with HyperFrames 0.10.8 (lint clean). Four cards built up one by one into a 2×2 board above the head, with a two-tier caption under it.

**Not tested:** a real creative edit on Boat, and the live API's response to the full schema. There's no `ANTHROPIC_API_KEY` or `BOAT_API_KEY` here. On the next run, look in the Boat log for "Structured planning was rejected (400: …)". It shows the API's exact reason.

## Setup outside the repo

If Vercel has `BOAT_EDIT_PLANNER=api` set explicitly, remove it or change it to `claude-code` to get creative edits. The code default only applies when the variable is unset.

## Decisions and trade-offs

- **Fallback, not a smaller schema:** I couldn't measure which part trips the compiler without an API key. Retrying without the grammar keeps every feature, and `cleanPlan` already guards each field.
- **Only public domain and CC0:** CC BY or BY-SA images would need an on-screen credit. Claude Code draws missing diagrams in SVG instead.
- **Creative mode only:** boards and two-tier captions are in creative mode only. The planned renderer still shows one photo card at a time and one caption size. Adding them there means new schema fields, which is the part that's already too big.

## Open issues and next steps

- Once the API's rejection reason is known, shrink the planner schema so the first request compiles.
- Add boards and two-tier captions to the planned renderer if the API planner stays in use.
- Creative edits cost more and take longer than API plans, up to $15 and most of the VM's 30 minutes.

## Notes for the next agent

- `photo-cli.ts` is in `workerFiles`. It imports `pictures.ts` and runs from the worker folder on the VM through the `bin/photo` wrapper.
- Keep double quotes out of the double-quoted strings in the overlay analysis prompt. A stray one broke the module once while writing this.

## Follow-up: edits that ran out of time

**Report:** "Version 2 didn't finish", with the generic "The Boat editor could not finish this edit." The tail of the Boat log showed the planned edit running two full planning passes after the reference analysis ("Overlay check: 5 of 8 placed. Asking for more."), then stopping after "Motion graphics placed: 3/3", before the render finished. The red "Request timeout after 61334ms" was the Boat console's own log request, not the job.

**Likely cause:** with `claude-code` now the default, the creative edit ran first.
- Its deadline left about 4 minutes of spare time, counted from after the timeline download rather than from VM creation.
- When it failed or was stopped, its last `index.html` was thrown away.
- The fallback then ran the full planned edit, the overlay re-plan, and a render pinned to one HyperFrames worker. Together they overran the 30-minute VM.
- The worker never logged the actual error, so the full log can't confirm this.

**Changes:**
- **`worker/boat-entry.ts`:**
  - Logs `Edit failed: <stack>` (URLs redacted) before reporting the failure.
  - Passes a job deadline: process start + `jobSeconds` (1800 − 180 for provisioning − 90 for upload).
- **`worker/reference-preview.ts`:**
  - **One clock (`secondsLeft()`):**
    - Claude Code's deadline leaves the render estimate (60 + 5 s per second of video) plus 300 s for a planned edit from scratch. It logs how many minutes it gets.
    - The draft review and the overlay re-plan run only when the render estimate plus 240 s is still left; otherwise they log "Skipping …".
    - With less than the render estimate plus 180 s left, the fallback renders the default edit without a planning request.
  - **`renderPage`:** HyperFrames runs with `--workers auto` instead of `1`, with a timeout of whatever the job has left (at least 3 minutes). It logs the render time.
- **`worker/creative-edit.ts`:**
  - When Claude Code stops early (deadline, turns, budget, crash), the worker checks its last saved `index.html`. If that passes the usual checks, it renders it instead of falling back.
  - New `bin/time-left` tool. `EDIT.md` says when the hard stop comes, to have a complete lint-clean `index.html` saved by halfway, and to keep it working.

**Tested:**
- Typecheck and build pass.
- A stand-in `claude` that saves `index.html` and exits 1 now returns the saved composition ("Using the composition Claude Code saved before it stopped.").
- `bin/time-left` and `bin/photo` work from the workspace.

**Not tested:** `--workers auto` on the Boat VM. HyperFrames sizes workers to cores and memory, and drops to one worker on machines with 8 GB or less. The new "Rendered N s in M s" log line shows the speed-up.

## Follow-up: Boat VMs live 60 minutes

**Why:** Claude Code only got about 17 minutes inside the 30-minute VM. The creator's hand-run edits on the VPS took about 30 minutes.

**Changes:**
- **`vmSeconds = 3600`** in `worker/runtime.ts`, the single source for:
  - the VM TTL (`ttlSeconds` in `lib/editing/boat.ts`);
  - the worker's budget (`jobSeconds = vmSeconds − 180 − 90 = 3330 s`);
  - the signed URLs a job uses.
- **`lib/storage`:**
  - `signedMediaUrl` takes a `lifetimeMs` option.
  - Job URLs use `workerUrlLifetimeMs`: the VM's life plus 15 minutes. That covers the footage, references, B-roll, images and plan media (`lib/jobs`), the output upload, and the preview uploads (`signedPreviewUrl`).
  - Browser upload URLs keep 30 minutes.
  - Without this, an edit past 30 minutes would fail at the final upload.
- **Claude Code:** caps raised from 150 turns and $15 to 300 turns and $30, so the time isn't cut short by the turn or budget limit.

**What Claude Code gets now:** about 39–44 minutes for a 30–90 s video, after about 3 minutes of preparation. The render and a fallback planned edit are still reserved.

**Cost:** unchanged for jobs that finish, because the app stops the VM on the job's done or failed event (`lib/jobs` `stopBoatExecution`). A stuck job now runs up to 60 minutes of large-VM time instead of 30, and a creative edit can spend up to $30.

**Setup:** Boat may cap the TTL on some accounts (the SDK has a `giftLimit.maxTtlSeconds`). If `create` refuses 3600 s, lower `vmSeconds`.

## Follow-up: finding why renders quit

**Report:** edits still failed right after "Motion graphics placed", which is where the final render starts. The VM is `large` (8 vCPU, 16 GB).

**What we know:** only the generic Studio message was available. The old worker logged nothing about failures, and a failed HyperFrames render only kept stderr, while HyperFrames prints its reasons on stdout.

**One real failure mode, found here:** HyperFrames 0.10.8 refuses to render with less than 1 GB free in the project folder or in `/tmp` ("Low disk space", `RENDER_FAILED`). An edit writes references, B-roll, cutaways, overlay sheets, review snapshots and HyperFrames' extracted-frame cache (by default in `/tmp`, kept between snapshots). The VM's disk size isn't documented in the Boat SDK.

**Changes (`worker/reference-preview.ts`, `worker/creative-edit.ts`):**
- **Failure output:** `hyperframesCli` errors now include the last 25 lines of HyperFrames' stdout and stderr, and say whether the command was stopped by its timeout. Together with the "Edit failed:" log from the previous follow-up, the Boat log will show the real reason.
- **`logDisk`:** logs the free space in the workspace and in `/tmp` at the start of the job and before the render.
- **`freeSpace` (before the final render):** removes `reference-N.mp4`, `previous.mp4`, `speech.wav`, `review/`, `footage/` sheets, `.hf-cache` and the reference copies in `references/`. The composition only uses the footage, B-roll, images, photos and fonts.
- **`HYPERFRAMES_EXTRACT_CACHE_DIR`:** set to `<workspace>/.hf-cache` for the worker's own HyperFrames calls and in `bin/hf` and `bin/snap`, so the frame cache is removed with the job.
- **`renderPage`** is exported, for tests.

**Tested:** on this server, with 0.9 GB free, `renderPage` failed with "HyperFrames render failed: … ✗ Low disk space 0.9 GB free at /tmp …", and the disk line was logged first. Typecheck and build pass.

**Still unknown:** whether disk is the cause on Boat. The next failed run's log will say.
