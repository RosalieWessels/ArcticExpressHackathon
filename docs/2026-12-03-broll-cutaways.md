# Boat edits cut to the creator's B-roll

- **Date:** 2026-12-03
- **Author:** Rosalie
- **Written with:** Claude Code
- **Branch / PR:** `rosalie/broll-cutaways`
- **Area:** Edit jobs (`lib/jobs`), Boat (`lib/editing/boat.ts`), Boat worker (`worker/broll.ts`, `worker/reference-preview.ts`)

## Summary

Clips marked as B-roll now appear in Boat edits. Each B-roll clip is sent with the job. Claude sees stills from each clip and picks cutaways: which clip, over which words, and from which second in the clip. The B-roll fills the frame while the voice and captions continue, then the edit cuts back to the speaker. When nothing plans a cutaway, the worker spreads the B-roll through the video itself.

## Why

B-roll never showed up in an edit:
- **Studio:** sent B-roll only as file names in the brief, and only when no clip was picked. Boat edits always pick one, so Claude never heard about it.
- **`submitEdit`:** sent only the chosen clip, or refused with "Choose one clip to edit."
- **Boat:** accepted exactly one footage URL.
- **Worker:** rendered a single video track.

The only things that covered the voiceover were photo pop-ups and graphics.

## What changed

- **Job (`EditJob.brollUrls`):** carries the B-roll's names and signed URLs, up to `maxBrollClips` (6).
  - `submitEdit` collects every ready footage asset with `role: "broll"` except the clip being edited.
  - B-roll no longer counts as a main clip, so a project with one clip plus B-roll no longer hits "Choose one clip to edit."
  - Duplicate file names get a number prefix.
  - Automatic upload edits and plan renders send none.
- **Boat:** checks the B-roll URLs like the other media and routes them through the dev tunnel.
- **Plan (`CaptionPlan.cutaways`):** a list of `{ clip, startWord, endWord, from }`, up to `maxCutaways` (12). The callback schema validates it, so it is saved with the plan and kept across revisions.
- **`worker/broll.ts`:**
  - Downloads each clip and takes three stills from it.
  - Cleans Claude's cutaways.
  - Times each one: 0.9 to 4.5 s, never in the first 1.6 s, at least 1.5 s between cutaways, never over a planned graphic or photo, and never past the clip's end.
  - Trims each one into its own muted 30 fps file. A clip close to the frame's shape is cropped to fill it. A much wider or taller one is fitted over a blurred, darkened fill of itself, per `reel-editing.md`.
  - Adds the `<video>` clips and their GSAP cut-in and cut-out.
- **`readStyle`:** shows Claude each clip's name, length and timed stills, and gives the rules for cutaways. They count toward the overlay target and the 3–5 s motion rhythm.
- **Composition:** cutaways sit above the footage and below photos, graphics and captions. Punch-ins skip them.
- **Fallback (`autoCutaways`):** a new edit with B-roll but no planned cutaways, including one planned without Claude, gets cutaways at pauses through the middle of the video. Revisions follow the plan, so "remove the B-roll" works.
- `worker/skills/reel-editing.md`: adds the cutaway rule.

## How to run and test

- `npm run typecheck` passes.
- A Node check with synthetic clips:
  - Cleaning drops unknown clips and reversed word ranges.
  - Timing drops a cutaway that overlaps a graphic and one closer than 1.5 s to another.
  - Trimmed files are 1080×1920 and match their timed length. Frames are counted instead of using `-t`, which was one frame short.
  - Landscape B-roll fits over a blurred fill.
- A real HyperFrames 0.10.8 render at 270×480 with a colour-cycling B-roll clip:
  - The speaker shows before the cutaway.
  - The B-roll plays (its colour changes) under the captions during the cutaway.
  - The speaker is back after it.

Not tested: a full Boat job with Claude planning against real B-roll.

## Setup outside the repo

None. Clips must be marked as B-roll, either in the studio's media bin or in the content library.

## Decisions and trade-offs

- **Full-frame cutaways:** a cutaway never covers part of the face.
- **Graphics and photos win:** when they overlap a cutaway, the cutaway is dropped. The planner placed them on the words they illustrate.
- **Trimmed in advance:** each cutaway is its own file, cut with FFmpeg, rather than using `data-media-start`. This keeps the composition simple and the clip's size and frame rate predictable.
- **One clip at a time:** B-roll downloads one clip at a time with a 1 GB cap per clip. A failed clip is skipped and does not fail the edit.

## Follow-up: B-roll first, sent as the studio shows it

The first test still showed stock photo pop-ups and no B-roll. The creator's job logs were not available, so these are the gaps in the code that produce that result:

- **The studio's role came from this browser.** The studio decides B-roll from the browser's saved roles first, and the server used only the role saved with the asset. A clip shown as B-roll but saved as a main clip was never sent.
  - Fix: the studio now sends `brollAssetIds` with the edit, and saves any role that differs on the server.
  - The server treats a clip as B-roll if its saved role says so or it is in that list.
- **Photos beat B-roll.** A cutaway overlapping a photo pop-up was dropped.
  - Fix: B-roll now gives way only to graphics, and photos overlapping a cutaway are dropped.
  - With B-roll present, photo pop-ups are removed unless the brief mentions photos, pictures or images, and Claude is told to return none.
- **Revisions of older cuts got no fallback.** Fix: the automatic cutaways now also apply to revisions, unless the previous cut already had cutaways. That keeps "remove the B-roll" working.
- **Slow downloads failed.** Fix: the B-roll download timeout is now 240 s instead of 90 s, for large phone clips over the dev tunnel.
- **No way to see what happened.** Fix: the result now carries `captions.broll = { sent, used }`, and the studio shows "Cut to B-roll N times (K clips sent)" under the version.
  - If K is 0, no B-roll reached the job.
  - If N is 0, the clips arrived but no cutaway fit.

## Open issues and next steps

- B-roll audio is never used. A clip with useful sound (for example a product click) would need its own audio track.
- Uploading a clip as B-roll with auto-edit on still starts an automatic edit of that clip. That was already the case before this change.
- Mock mode ignores `brollUrls`.

## Notes for the next agent

A new worker file must be added to `workerFiles` in `lib/editing/boat.ts`, or Boat never copies it and the worker fails to start. `worker/broll.ts` was missing from that list in the first commit (`7834705`) and was added in the next one.

Cutaway file names are `cutaway-N.mp4` in the render workspace. The plan refers to B-roll by the name sent in `brollUrls`. If a later job's B-roll names don't match, those cutaways are dropped.
