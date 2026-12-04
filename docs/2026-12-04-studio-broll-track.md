# Show B-roll where the edit uses it

- **Date** 2026-12-04
- **Author** Rosalie
- **Written with** Codex
- **Area** Studio (Christian), job callbacks (Oljen), Boat worker (Rosalie)

## Summary

Upload cutaways under **Media → B-roll**. The source timeline shows the primary clips, and Start edit passes available cutaways to Claude. The finished timeline shows the rendered cutaways at their actual times on one B-roll track. Clicking one seeks to its start.

## Why

The source timeline used to draw unplaced B-roll end to end, which suggested it would play in that order. Finished versions showed a full-length B-roll bar even if the edit only cut away briefly. The planner also had a quota and an automatic fallback that could insert a clip without a good match.

## What changed

- Studio keeps available cutaways in Media and requires at least one primary clip to start a new edit.
- Claude can omit individual clips or all B-roll when the brief, reference, and footage give it no useful placement. The automatic fallback is limited to jobs using the unplanned default style.
- Boat reports the start and end of each cutaway that made it into the composition. The callback accepts both those ranges and the earlier count-only format.

## How to test

- Upload a talking-head clip and a few B-roll clips, then open **AI edit**. The source timeline shows the talking-head clip, and B-roll goes into the job as separate inputs.
- In a finished version, look for a single B-roll row with a segment for each rendered cutaway. Click a segment to seek.
- A local worker and schema smoke check verified that rendered ranges survive the callback, older count-only jobs still validate, and the planner accepts an empty cutaway list.
- Chrome verified that source B-roll is hidden, B-roll IDs still go to the job, and finished cutaways appear as separate segments on one row. Click-to-seek was verified with a range-enabled preview. The in-memory demo upload endpoint serves whole files, so this check used the static MP4 for playback.

## Setup outside the repo

None. This works with the existing Boat snapshot.

## Decisions and open issues

Older exports have counts but lack cutaway timestamps, so their timeline omits the timed row. The track describes the finished MP4 and supports navigation.
