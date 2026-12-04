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
