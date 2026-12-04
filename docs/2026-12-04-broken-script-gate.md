# Creative edits with a failing script or stacked text are no longer rendered

- **Date:** 2026-12-04
- **Author:** Rosalie Wessels
- **Written with:** Claude Code
- **Branch / PR:** pushed straight to `main` (the owner asked for no feature branch)
- **Area:** worker (creative edit)

## Summary

The readability gate now also catches a composition whose script fails in the browser, and local files the page can't load. If an edit still has a failing script after the fix session, or has text overlapping text in more than 20% of the video, it is rejected and the worker renders the planned edit instead. `bin/check` reports these problems to Claude Code while it edits.

## Why

A creative edit (`f5db3f96…mp4`, 19 s) came out with every caption chunk stacked on top of the others, plus the hook title and the photo card, all on screen from the first frame. Nothing changed over time except the footage and a full-frame B-roll clip at the end. That is how HyperFrames renders a page whose GSAP timeline never ran: everything stays in its static CSS state. Another edit from the same pipeline was fine, so the problem is the composition, not the renderer.

The gate missed it because `layoutCheck` only read the `layout` and `contrast` sections of `hyperframes check`. Tested locally: with a script that throws, `check` reports layout `ok` with zero overlaps, while the error appears only under `runtime` as `page_error` (or under `lint` as `invalid_inline_script_syntax`). `readComposition` only checks that the string `__timelines` appears, and only logs lint. And when the fix session did not help, the worker rendered the original composition anyway.

## What changed

- `worker/layout-check.ts`:
  - Also reads `lint` and `runtime`.
  - `page_error` and `invalid_inline_script_syntax` count as a failing script. `http_error` and `request_failed` (except favicon) count as missing files. Both are blocking.
  - Returns `scriptFails` and `overlapShare`, the share of sampled moments where text overlaps text.
  - `describeFindings` explains a failing script in plain words.
- `worker/creative-edit.ts`, in `fixReadability`:
  - The fix prompt covers script errors.
  - A fix that still fails, or newly fails, is not kept.
  - A composition is rejected (throws, so the worker falls back to the planned edit) when its script fails or `overlapShare > 0.2` after the fix attempt, or when there is no time left for a fix.
  - The EDIT.md tools line now describes the new `bin/check` output.
- `worker/skills/creative-edit.md`: step 8 says to re-run `bin/check` after every script change.

## How to run and test

- `npm run typecheck`, `npm run build` and the worker imports check pass.
- `node worker/layout-check.ts 4`, run in a workspace whose script throws, reports "The page's script fails: window.notDefinedHelper is not a function…" and exits 1. The same workspace with a working script reports no script error.
- Stand-in creative run where the stand-in Claude Code leaves a throwing script: `runCreativeEdit` throws "Claude Code's composition was rejected: its script fails in the browser". A normal stand-in run, with GSAP present as on the Boat (`prepareRenderer` copies it before editing), still returns the composition.
- Not verified:
  - The exact exception in the user's edit; its Boat log and `index.html` were not available, so the diagnosis comes from the frames.
  - The 20% overlap threshold against real edits.

## Setup outside the repo

None.

## Decisions and trade-offs

- Rejecting falls back to the planned edit rather than the starter composition. The planned edit still places photos, graphics and B-roll, so it is closer to what the creator asked for.
- Missing files are blocking for the fix session but not on their own a reason to reject: one missing image is a smaller loss than throwing away the edit.
- The 20% overlap threshold lets a short overlap at one moment through, but rejects captions stacked over each other through much of the video.

## Open issues and next steps

- If good edits get rejected, look at the `Readability check:` lines in the Boat log and tune `maxOverlapShare`.
- A script that throws after registering the timeline also counts as failing, even if most of the animation runs.

## Notes for the next agent

- `hyperframes check` can report layout `ok` for a page whose script is dead: always look at `runtime` too.
- The stand-in harness has no GSAP unless you copy `gsap.min.js` into the workspace; without it every run now fails the gate, as it should.
