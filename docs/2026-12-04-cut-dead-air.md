# Cut dead air out of talking-head footage

- **Date:** 2026-12-04
- **Author:** Rosalie
- **Written with:** Claude Code
- **Branch / PR:** pushed straight to `main` at the user's request
- **Area:** Boat worker (`worker/silence-cut.ts`, `worker/reference-preview.ts`, `worker/creative-edit.ts`, `worker/skills/creative-edit.md`), Boat file list (`lib/editing/boat.ts`)

## Summary

When the footage is a talking head, the Boat worker now cuts the dead silences out of the clip before it plans the edit. Picture and sound are cut together, and each cut keeps a short breath. Every later step (captions, graphics, photo cards, B-roll, the audio mux, and Claude Code's own composition) works on the tightened clip. Both planners are told where the jump cuts are, so they can hide them with punch-ins.

## Why

The creator wanted pauses removed from talking-head videos. Until now the edit always kept the footage's original timing: the voice is muxed back from `opening.mp4` on the same clock, so no planner could cut it.

## What changed

- **`worker/silence-cut.ts` (new):**
  - `isTalkingHead`: true when a face is visible in at least 60% of the face-track samples.
  - `keepsPauses`: true when the brief asks to keep the pauses, says "don't cut", or asks for "no jump cuts". The clip is then left as recorded.
  - `quietRanges`: FFmpeg `silencedetect` at −35 dB.
  - `planCut` decides which pauses to cut:
    - a gap between words is cut when it is at least 0.6 s long **and** at least 70% of it is quiet audio, so laughs, breaths or speech the transcript missed stay in;
    - each cut keeps 0.14 s after the last word and 0.10 s before the next one;
    - the wait before the first word is trimmed when it's at least 0.25 s, down to 0.08 s (it costs the hook);
    - the end keeps a 0.35 s tail;
    - boundaries snap to the frame grid;
    - it does nothing if less than 0.4 s would go, or if more than 65% of the clip would.
  - `cutDeadAir` re-encodes `opening.mp4` in place:
    - the video runs at a constant frame rate (24, 25, 30, 48, 50 or 60, whichever is nearest), and `select` keeps whole frames;
    - the audio is trimmed per kept stretch with `atrim` and joined with `concat`;
    - it checks that the new length matches the plan.
  - `remapWords` and `remapFaces` move the transcript and the face track onto the new clock.
- **`worker/reference-preview.ts` (`renderCaptionedEdit`):**
  - Right after transcription and face tracking, it cuts the dead air, then uses the new words, faces and duration for everything after.
  - Logs `Cut X s of dead air in N places: A s → B s.`
  - A failed cut logs a warning and keeps the clip as recorded.
  - The API planner gets a `JUMP CUTS` note listing the first word after each cut, with advice to punch in there.
- **`worker/creative-edit.ts` and `worker/skills/creative-edit.md`:** `EDIT.md` lists the jump-cut times and tells Claude Code to hide them the way the references treat cuts. Without a clear reference, it alternates framing between about 1.0× and 1.08× around the face.
- **`lib/editing/boat.ts`:** ships `silence-cut.ts`.

## How to run and test

- `npm run typecheck` and `npm run build` pass, and every worker import is shipped.
- A synthetic test clip: 11 s at 29.97 fps, with a tone and a white flash during "speech". It had pauses of 0.5 s at the start, 1.5 s, 0.4 s and 2 s.
  - It was cut to 6.9 s; the 0.4 s pause stayed.
  - Audio and video are both exactly 6.9 s.
  - In the output, each tone starts within about 10 ms of its white flash (1.806/1.800, 3.710/3.700, 5.543/5.533 s), and matches the remapped word starts.
- `planCut` refuses to cut a gap with no words but loud audio. `keepsPauses` matches "keep the pauses", "don't cut", "no jump cuts" and "don't remove the silences", but not "cut the pauses".

**Not tested:** a full Boat run on real footage. This machine has no `BOAT_API_KEY` or `ANTHROPIC_API_KEY`. On the first run, check the Boat log for the "Cut … of dead air" line, and check lip sync around the jump cuts.

## Setup outside the repo

None.

## Decisions and trade-offs

- **When to cut:** before planning, not in the composition. HyperFrames plays one footage clip on one clock and the voice is muxed from `opening.mp4`, so cutting the source keeps every later step unchanged and in sync.
- **Transcript and audio must agree:** Whisper's word times alone could cut real speech it missed, and audio alone would cut quiet speech.
- **`aselect` is not used:** in FFmpeg 8.0.1 (Ubuntu) it passed every audio frame through, even with `aselect=0`. Audio is cut with `asplit` + `atrim` + `concat` instead. That's cheap, because audio is small.
- **Talking heads only:** b-roll-style or faceless footage keeps its pauses, since silence there may be intentional (music, visuals).

## Open issues and next steps

- The studio has no toggle yet. The only opt-out is the brief ("keep the pauses").
- Jump cuts aren't hidden automatically in planned edits: they rely on the planner choosing punches at the listed words. An automatic alternating zoom at each cut could follow.
- Filler words ("um", "uh") are not removed, only silences.
- The studio's suggestion "pauses of dead air" still measures the source, not the edit.

## Notes for the next agent

- After the cut, `duration`, `words` and `faces` in `renderCaptionedEdit` are on the tightened clip. Anything that needs source time has to run before the cut, or map times through `kept`.
- `publishFrame("source")` runs before the cut, on the original clip.
- Keep cut boundaries on the frame grid, or picture and sound drift apart at each cut.
