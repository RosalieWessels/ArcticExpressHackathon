# Roast works with the Boat editor: edits are measured when they render

- **Date:** 2026-12-03
- **Author:** Sangeeths
- **Written with:** Claude Code
- **Branch / PR:** `feature/roast-on-boat`
- **Area:** `worker/measure.ts` (new), `worker/boat-entry.ts`, `worker/reference-preview.ts`, `lib/editing/boat.ts` (Rosalie's area); `lib/jobs/index.ts` (Oljen's area); `lib/roast/index.ts`, `app/api/roast/route.ts`, `components/studio/roast-panel.tsx`, `lib/schemas.ts`, `types/index.ts`

## Summary

Roast failed on the live site with "Real media analysis runs in the Boat worker, which is not wired yet. Use EDITOR_MODE=mock." Now every Boat edit measures its finished video on the VM (shots, cuts per minute, loudness, size, transcript) and sends the numbers with its completion. The app saves them as that version's analysis, so roast works on every new version and revision. Versions without measurements (made before this change) show a clear note in the roast drawer instead of a button that errors.

## Why

Roast needs a `MediaAnalysis` of the video. `startAnalysis` in `lib/analysis/index.ts` only has a mock implementation and throws 501 when `EDITOR_MODE` is not `mock`. Production runs `EDITOR_MODE=boat`, so every roast failed. This was listed as an open issue in `docs/2026-12-03-roast-mode.md`. Setting `EDITOR_MODE=mock` in production is not a fix, because every edit would then return the sample video.

## What changed

- **`worker/measure.ts`** (new): `measureVideo(path, words)` runs on the Boat VM after rendering:
  - FFprobe reads the duration, width and height.
  - FFmpeg scene detection (`select='gt(scene,0.3)'`) finds the shot boundaries; at most 400 shots.
  - FFmpeg `ebur128` measures integrated loudness in LUFS; undefined when there is no audio.
  - The edit's own Faster-Whisper words are grouped into transcript lines, breaking on sentence ends, pauses over 0.6s, or 9 words; at most 200 lines. The edit renders on the source's timeline, so word times fit the output.
- **`worker/reference-preview.ts`**: `renderCaptionedEdit` also returns `words`.
- **`worker/boat-entry.ts`**: measures the output while it uploads and adds `analysis` to the completed event's `result`. A failed measurement is logged and left out; it never fails the edit.
- **`lib/editing/boat.ts`**: `measure.ts` is added to `workerFiles`, so it is uploaded to the VM.
- **`types/index.ts`**: new `MeasuredVideo` type, and an optional `analysis` field on `EditResult`.
- **`lib/schemas.ts`**:
  - `jobEventInput.result.analysis` accepts any value.
  - A separate `measuredVideoInput` validates it, with bounds above the worker's own caps.
  - So a malformed measurement is dropped instead of rejecting the completed edit.
- **`lib/jobs/index.ts`** (`recordJobEvent`): the measurements are taken off the event before it is stored, validated, and saved with `saveAnalysis` under the output asset's id (the job id) with `source: "worker"`. Invalid ones are logged and ignored.
- **`lib/roast/index.ts`**:
  - New `roastAvailability(user, assetId)`.
  - In `readyAnalysis`, when not in mock mode and no analysis exists, roast now returns a 409 with a clear message instead of reaching the 501.
- **`app/api/roast/route.ts`**: new `GET /api/roast?assetId=…` returns `{ available, reason? }` and spends nothing.
- **`components/studio/roast-panel.tsx`**:
  - Checks availability when a version opens.
  - When the version can't be roasted, a note replaces the heat picker and button.
  - The button is disabled while checking. A failed check leaves the button on.

## How to run and test

- `npm run typecheck` passes (re-run on 2026-12-04 after rebasing onto `main` at f7eee7b; one import conflict in `lib/jobs/index.ts` resolved, since `main` dropped `uploadCompletionInput`).
- 2026-12-04, after the rebase: `measureVideo` on a generated 6s clip again returned 3 shots, 20 cuts per minute and −21.8 LUFS, with the words grouped into 2 transcript lines. `measuredVideoInput` accepts that output and rejects an empty shot list. A completed event with junk `analysis` still passes `jobEventInput`, so a bad measurement can't block an edit.
- **`measureVideo` on real files** (local FFmpeg 7):
  - On a generated 6s clip with cuts at 2s and 4s and a sine tone, it returned 3 shots at 0–2, 2–4 and 4–6s, 20 cuts per minute, and −21.8 LUFS.
  - On `public/media/edited-10s.mp4` and `public/demo/sample.mp4`, both silent and without cuts, it returned 1 shot and no loudness, which is correct.
  - Run time was 40–150ms.
- **`applyJobEvent` against the memory store**, in both `EDITOR_MODE=mock` and `boat`:
  - A completed event with good measurements completes the job, keeps `analysis` off the stored event, and saves a `ready`/`worker` analysis.
  - Malformed measurements are logged and ignored, and the job still completes.
  - No measurements: in boat mode, availability is false with the reason.
- **`roastVideo` in boat mode**: a template roast (no Claude key) on measured numbers quotes them, for example "Integrated loudness −21.8 LUFS". On an unmeasured version it returns 409 with the new message.
- **Roast drawer in Chrome**, with the page's fetch patched in the browser to show one finished version: the unavailable note renders in place of the controls, and the available state shows the heat picker and an enabled Roast button.
- **Endpoint**: `GET /api/roast` without `assetId` returns 400, and an unknown asset returns 404.
- **Not verified:** a real Boat run end to end. The worker change runs under `node --experimental-strip-types` on the VM, and the VM needs `ffmpeg` with the `ebur128` and `scene` filters (both are standard FFmpeg). Run one edit on staging and confirm that the version's roast drawer shows the Roast button and that the roast quotes real numbers.

## Setup outside the repo

None. If `BOAT_WORKER_SNAPSHOT` pins a snapshot, the worker files are still uploaded on each run (`workerFiles`), so no new snapshot is needed.

## Decisions and trade-offs

- **Measure inside the edit, not as a separate Boat job.** The VM already has the file, FFmpeg and the transcript, so measuring adds a fraction of a second and no extra VM. A separate analysis job would take minutes to boot, longer than roast's 15-second wait.
- **The measurements travel with the completion event** rather than through a new endpoint, so they reuse the job's callback token and the command-status fallback.
- **Validated separately from the event schema**, so a measuring bug can never stop an edit from completing.
- **No contact sheet** for Boat-measured videos: roast works without one, and uploading another image per edit wasn't worth it yet.
- **Old versions stay unroastable** instead of being re-measured. The note tells the creator to make a revision.

## Open issues and next steps

- **`analyze_media` over MCP** and roasts of uploads and library videos still have no real measurement outside mock mode. A standalone Boat analysis job would cover them.
- **Contact sheet**: add one from the worker (upload a JPEG next to the preview frames) so Claude's roast can see the edit.
- **Credit restore text**: credits returned for a failed roast still show the generic restore description.

## Notes for the next agent

- **Owners:** Rosalie owns `worker/` and `lib/editing/`; Oljen owns `lib/jobs/`. Both should review this change.
- **Worker TypeScript:** keep worker files strip-only (no enums, no parameter properties), with `.ts` import paths and `import type` for types.
- **Keep the limits in step:** the bounds in `measuredVideoInput` must stay above the caps in `worker/measure.ts`. Otherwise every measurement is dropped. The edit still completes, but roast is unavailable.
