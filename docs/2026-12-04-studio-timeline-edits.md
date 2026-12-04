# Start Studio edits from the source timeline

- **Date** 2026-12-04
- **Author** Rosalie
- **Written with** Codex
- **Branch** `codex/boat-claude-code`
- **Area** Studio (Christian), jobs and schema (Oljen), Boat worker (Rosalie)

## Summary

The AI edit tool shows the source timeline. **Start edit** submits the primary clips in their displayed order, B-roll as cutaway inputs, and the prompt entered by the creator. Studio locks the timeline and switches the preview to progress while the edit runs.

## Why

The Studio layout on main shows several clips on the source timeline, but its Boat edit form still asked for one clip. Job inputs and loading now follow what the timeline shows at submission.

## What changed

- Studio captures the timeline IDs when the creator starts an edit. It shows a submitting state immediately, then the existing worker progress and preview, and unlocks the timeline when the job finishes or fails.
- The jobs API checks the ordered IDs against ready project footage and saves the selection with the job so a revision can reuse it. Existing callers can still select a single source clip.
- The Boat worker fits primary clips to the first clip's frame, adds silence where a clip has no audio, and joins the clips in order before transcription, face tracking, Claude Code planning, and final rendering. B-roll stays available as separate cutaway material.
- The merged worker still measures completed versions for Roast. Next's production file tracing includes the worker bootstrap script and the animation prompt.

## How to run and test

- Open a project with at least two primary clips and optional B-roll. Open **AI edit**, enter a prompt, and click **Start edit**. The timeline should stay visible and locked while the monitor reports progress.
- A mock Studio browser check submitted two primary clips and one B-roll, verified the order and unchanged prompt, observed the locked timeline and completed video preview, and verified input reuse on revision.
- A local FFmpeg fixture joined portrait and landscape clips with different frame rates, preserved clip order, supplied audio for a silent clip, and decoded the result.
- A large Boat VM restored from the saved snapshot ran the job worker with two synthetic clips and one reference. Claude Code reviewed the draft, the MP4 preserved clip order, and the worker sent a completed callback with Roast measurements. Firebase delivery and editing quality on creator footage were outside this check.
- `npm run typecheck` and `git diff --check` passed.

## Setup outside the repo

The existing preloaded Boat snapshot and Claude Code configuration apply. No new provider credentials or Storage resources are required.

## Decisions and trade-offs

The first primary clip determines the output frame for a multi-clip timeline. Later clips are fitted inside it. The joined primary sequence keeps its source order, and the worker applies captions, graphics, camera moves, and B-roll around it.

## Open issues

The primary timeline still has a combined 120-second cap. Trim, split, and reorder controls are outside this change, as is full-frame visual verification with creator footage.

## Notes for the next agent

Keep the Studio render and the submitted IDs derived from the same timeline. If the worker gains additional files, add them to the Boat upload list and check Next's production tracing.
