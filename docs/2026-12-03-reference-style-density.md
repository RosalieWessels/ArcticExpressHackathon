# Match the references' style and amount of overlays in Boat edits

- **Date:** 2026-12-03
- **Author:** Rosalie
- **Written with:** Claude Code
- **Branch / PR:** not committed yet
- **Area:** Boat worker (`worker/reference-preview.ts`, `worker/caption-plan.ts`, `worker/pictures.ts`, `worker/skills/animate.md`), callback validation in `lib/schemas.ts` (Oljen)

## Summary

The Boat edit planner now sees each style reference across its whole length with timestamps, sees the new video across its whole length with word timings, and runs on Claude Opus 5.5. Before planning, it must describe the references and count their overlays per minute. It then plans about that many graphics and photo pop-ups for the new video's length, spread out like the references.

## Why

Edits were consistent but often did not look like the references and had fewer graphics than the references. The planner (Claude Haiku 4.5) saw six untimed stills per reference, so it could not tell how often graphics appear. For the new video it saw three frames from the first four seconds, a transcript without timings and no length, so graphics clustered at the start and could not fit later footage. Photo pop-ups were only added when the brief asked for them, and graphics were capped at four scenes.

## What changed

- `readStyle` (`worker/reference-preview.ts`):
  - **Model:** `claude-opus-5-5`, effort `high`, `max_tokens` 16000 and a 240 s timeout, because thinking is always on for this model.
  - **Fallbacks:** server-side refusal fallbacks are on (`fallbacks: "default"` with the `server-side-fallback-2026-07-01` beta). A refusal or `max_tokens` stop now gives a clear `Claude …` error.
  - **References:** each is sent as frames with timestamps and its length.
  - **New footage:** frames across the whole clip (4–10, about one every 5 s), its length, and the transcript as `index:word@start`.
  - **Output schema:** opens with `referenceAnalysis` (caption, graphics and pacing notes, overlay count, overlays per minute) and `overlayTarget`. Both are logged and removed before the plan is saved, so the stored plan and the callback contract are unchanged.
  - **Prompt:** asks for about rate × length overlays, spread across the video on the beats they illustrate, with colours chosen against the actual footage. Photo pop-ups are now used when the references use them, not only when the brief asks.
- **Frame sampling:** `sampleStyleFrames` returns `{ duration, frames: { t, data }[] }`, with two opening frames and the rest evenly spaced. A budget of 48 frames is shared by all references (8–16 each), and short clips get fewer. FFmpeg runs four frames at a time. A revision's previous video gets 8 frames.
- **Limits:** graphic scenes went from 4 to 8 (`graphicLimits.cues`, which the callback schema already reads), and photo pop-ups from 4 to 6. That limit is now `maxPictures` in `worker/caption-plan.ts`, shared by `worker/pictures.ts` and `lib/schemas.ts`.
- `worker/skills/animate.md`: after the opening, match the references' overlay density across the whole video.

## How to run and test

`npm run typecheck` passes. A local script ran the real sampler on generated 40 s and 3 s clips: the 40 s clip got 9 frames from 0.15 s to 39.7 s, and the 3 s clip got 6. It then called `readStyle` with a stubbed `fetch`. That check confirmed the model, effort, fallback header and `fallbacks`, that the schema starts with `referenceAnalysis` and `overlayTarget`, the frame labels, the timed transcript, and that the analysis is removed from the returned plan.

Not verified: a live Claude call (no API key on this machine), a real Boat render, and whether the new plans actually match references better. Check the Boat logs for `Reference analysis:`, `Overlay target … planned …` and `Motion graphics placed: x/y`.

## Setup outside the repo

None. The same `ANTHROPIC_API_KEY` is used. The Anthropic organization needs access to Claude Opus 5.5.

## Decisions and trade-offs

- **Raw `fetch` kept:** the VM receives single TypeScript files with no npm install, so the Anthropic SDK is not available there.
- **Cost:** Opus 5.5 with up to about 60 images (640 px wide, roughly 1k tokens each) costs about $0.25–0.40 per planned edit, against about $0.06 on Haiku 4.5. It is also slower; expect the "Planning the edit" step to take one to two minutes.
- **Prompt, not code, sets the count:** the overlay count is asked for in the prompt and logged, not enforced in code, because the creator's brief can ask for more or fewer.

## Open issues and next steps

- `placeGraphics` (`worker/graphics.ts`) skips a graphic when no face was detected in its time window, and when there is too little headroom above the face. In close-ups or cutaways this lowers the rendered count below the plan. Compare `Motion graphics placed: x/y` with the target before changing that rule; it protects the never-cover-the-face rule.
- Overlay density is inferred from stills. A short pop-up between two samples can be missed.
- The separate reference preview script (`claude-preview.ts`) still uses Haiku 4.5.

## Notes for the next agent

Keep `graphicLimits`, `maxPictures`, the Claude output schema in `readStyle`, `cleanGraphics`/`cleanCues` and `lib/schemas.ts` in sync. `referenceAnalysis` and `overlayTarget` must stay first in the schema's `properties`: the model writes fields in that order, so the plan follows the measurement.
