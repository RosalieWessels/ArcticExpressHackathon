# Measured overlay timeline per reference, and photo cards by the head

- **Date:** 2026-12-04
- **Author:** Rosalie
- **Written with:** Claude Code
- **Branch / PR:** pushed straight to `main` at the user's request
- **Area:** Boat worker (`worker/overlay-timeline.ts`, `worker/reference-task.ts`, `worker/reference-preview.ts`, `worker/creative-edit.ts`, `worker/pictures.ts`, `worker/caption-plan.ts`, `worker/skills/creative-edit.md`), library evidence (`lib/library`), plan schema (`lib/schemas.ts`), types

## Summary

Each style reference now gets a measured overlay timeline: every graphic, text pop, sticker, photo, video and full-screen moment, with its start and end, kind, position (above, beside or below the head, or full frame), size, motion and look. Example frames of those overlays are also saved. An edit scales the references' timelines to the new video's length, then uses the result as a target in the API planner and in Claude Code mode. If the draft falls short of the target, the planner gets one re-plan with feedback. Prompts now push edits to be as bold as the references. Photos are no longer full-frame like B-roll: they pop up as framed cards above or beside the speaker's head, and the frame style (border, color, radius, shadow, tilt) is picked to match the references.

## Why

The creator said edits still felt conservative compared with the references. Planners only estimated overlay density from a few stills, so edits had fewer overlays and a different mix than the reference. Photos filled the frame like B-roll, when the creator wanted pop-up pictures by the head.

## What changed

- **`worker/overlay-timeline.ts` (new):**
  - `analyzeOverlays` tiles the reference into 4×3 contact sheets, one frame every 0.5 s (at most 24 sheets). Claude Opus 5.5 logs each overlay event and each punch-in against a JSON schema.
  - The events are then cleaned and turned into stats: per minute, average seconds on screen, the share of time covered, the first appearance, and the shares by kind and by position.
  - It also builds an example sheet showing up to 6 events × 3 frames each.
  - `overlayTarget` merges several timelines, weighting each by reference length, and scales them to the new video's duration. It uses largest-remainder rounding for the kind and position counts.
  - `describeTarget` and `describeTimeline` produce the text that goes into the prompts.
- **`worker/reference-task.ts`:**
  - `referenceAnalysisVersion = 2`, so older references are re-analyzed.
  - The overlay analysis runs in parallel with the style description.
  - The example sheet is uploaded to `overlaySheetUploadUrl`.
  - The result adds `overlayTimeline` and `overlayCaption`.
- **`lib/library/*`:**
  - The callback schema accepts the timeline.
  - `overlaySheetKey` stores the sheet next to the style sheet.
  - `styleEvidenceForEdit` passes the signed `overlayUrl`, the caption and the timeline to edits.
- **`worker/reference-preview.ts`:**
  - Project references are measured at edit time; library references use their saved timeline.
  - The target, timelines and example sheets go to the planner as "REFERENCE OVERLAYS".
  - The system prompt now tells the planner to:
    - use the measured count as `overlayTarget`;
    - copy the mix of kinds and positions and the overlays' look;
    - choose more motion when unsure.
  - After the review step, if fewer than 80% of the target's overlays are shown, the planner re-plans once with a `DRAFT CHECK` note listing the empty stretches. The new plan is kept only if it shows more overlays.
- **`worker/creative-edit.ts` and `worker/skills/creative-edit.md`:**
  - Claude Code gets the target in `EDIT.md`, `references/overlays-N.json` and `references/overlay-examples-N.jpg`.
  - It must match the count and mix in `PLAN.md`.
  - The brief says an edit calmer than its references is a miss.
- **Photo cards (`worker/pictures.ts`, `worker/caption-plan.ts`, `lib/schemas.ts`):**
  - `pictureClips` places each photo as a card in the largest space around the head that fits:
    - above the head (4:3);
    - or left or right of it, level with the face (4:5);
    - at least 26% of the width and 13% of the height;
    - always inside the safe area.
  - The card is full frame only when no such space fits.
  - Cards pop in with `back.out(1.9)` from scale 0.4 with a tilt that leans away from the face, drift, then pop out.
  - The planner sets `pictureStyle` (`border`, `borderColor`, `radius`, `shadow`, `tilt`). The default is a white 10 px border, radius 28, a strong shadow and a 4° tilt.
  - Limits were raised: graphics 16, pictures 10.

## How to run and test

- `npm run typecheck` and `npm run build` pass. Every worker import is listed in `workerFiles`.
- `analyzeOverlays`, `overlayTarget` and `describeTarget` were checked against a synthetic video with a mocked Claude response:
  - invalid events are dropped;
  - stats are correct (30 overlays/min, 0.69 coverage);
  - targets scale with length (20 s → 10, 45 s → 23, 90 s → 45) and keep the mix;
  - the example sheet renders.
- Photo cards were rendered with HyperFrames 0.10.8 over a fake face track:
  - a face low in frame puts the card above the head;
  - a face high on the right puts it to the left of the head;
  - a custom pink 22 px border, radius 60 and 8° tilt renders as set;
  - when the face moves mid-photo so that no space fits, the card falls back to full frame.

**Not tested:** a real Boat run with real references and the real Claude response. This machine has no `BOAT_API_KEY` or `ANTHROPIC_API_KEY`. On the first run, watch the Boat log for the line `Overlay target …` and for the re-plan line.

## Setup outside the repo

None. Existing library references are re-analyzed automatically because of the version bump. Each re-analysis costs one more Claude call per reference.

## Decisions and trade-offs

- **Measuring:** Claude reads contact sheets at 0.5 s rather than pixel diffing. It can tell kinds and positions apart, and pixel diffs can't. Overlays shorter than 0.5 s may be missed.
- **The target allows ±15%,** not an exact count. The draft check fires only below 80%, and there is a single re-plan, to protect the time budget.
- **The re-plan is kept only if it shows more overlays,** so it can never make the edit calmer.
- **Card or full frame:** photo cards give way to full frame only when the head leaves no space, rather than shrinking below readable size.

## Open issues and next steps

- Measurement costs one more Opus call per reference (up to 24 images). Cache project-reference timelines like library ones if this gets slow.
- The renderer's preset graphics can't copy every overlay look. Claude Code mode can.
- Photo-card positions use the face box over the photo's whole window. A speaker who moves a lot gets more full-frame fallbacks.

## Notes for the next agent

- New worker files must go in `workerFiles` in `lib/editing/boat.ts`.
- If you change the overlay analysis, bump `referenceAnalysisVersion` so saved references are refreshed.
- `OverlayTimeline` lives in the worker, and `types/index.ts` imports it from there. Keep the worker module free of Node-only top-level side effects so the app build stays clean.
