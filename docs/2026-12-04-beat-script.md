# Creative edits start from a beat script: one visual per spoken line

- **Date:** 2026-12-04
- **Author:** Rosalie Wessels
- **Written with:** Claude Code
- **Branch / PR:** pushed straight to `main` (the owner asked for no feature branch)
- **Area:** worker (creative edit), `lib/editing/boat.ts`

## Summary

Before Claude Code starts a creative edit, the worker now writes a beat script: every spoken line of the transcript, numbered and quoted, with exactly one visual each. A visual can be speaker only, hook text, title, short text, a named uploaded image or B-roll clip, a drawn graphic, or a CTA, placed above or beside the head. The script goes into `EDIT.md` and `BEATS.md`, and the skill tells Claude Code to follow it in order. When the creator's brief is already a beat script, it is used as written.

## Why

A short brief ("add captions, animations, images, and b-roll in the style of the reference") gave cluttered edits with stacked overlays. A brief written as a beat script (Christian's: quoted spoken lines, one visual each, the speaker always visible) gave excellent results. The difference was the brief, so the worker now writes that kind of brief itself.

## What changed

- `worker/beat-script.ts` (new):
  - `spokenLines` splits the transcript into lines at `. ? !` or a pause over 0.7 s, with 4–30 words per line.
  - `hasOwnScript` detects a brief that already is a script: at least 250 characters, and 3 or more quoted lines or 3 or more numbered lines.
  - `writeBeatScript` makes one structured-output request (Opus, medium effort) with the lines, the brief, the references' measured overlays and style notes, and a still of each uploaded image and clip. It then drops beats with invalid line numbers and turns image or B-roll beats with an unknown path into speaker-only beats. `formatScript` writes the script in the shape of the brief that worked.
- `worker/creative-edit.ts`: `beatScriptSection` adds the script to the brief and writes `BEATS.md`. If the request fails, the edit carries on without a script.
- `worker/skills/creative-edit.md`: the script decides *what* appears and the references decide *how*. PLAN.md follows the script line by line, and the measured overlay target now sets look and timing only, no longer the number of overlays to add.
- `lib/editing/boat.ts`: `beat-script.ts` is added to `workerFiles`.

## How to run and test

- `npm run typecheck`, `npm run build` and the worker imports check pass.
- Local script with a mocked fetch:
  - `hasOwnScript` returns true for Christian's prompt and false for the short brief.
  - Christian's spoken lines split into 10 lines.
  - Beats are formatted correctly, and an image with an unknown path falls back to speaker only.
  - One image was sent in the request.
- Stand-in creative run (mocked Anthropic request and stand-in Claude Code): `BEATS.md` and the `## Beat script` section of `EDIT.md` are written, and the edit completes.
- Not verified: a real run on the Boat with the real API and Claude Code, and how much it improves the visual result. That needs a test edit on the live app.

## Setup outside the repo

None. The request uses the existing Anthropic key list.

## Decisions and trade-offs

- We write a script with a separate API request rather than asking Claude Code to plan one itself. A short request with one fixed format keeps planning apart from building, which is what made the hand-written brief work.
- Speaker-only lines are allowed and encouraged, so lines are not filled for the sake of an overlay count.
- A brief that already is a script is not rewritten, so the creator's intent wins.

## Open issues and next steps

- `hasOwnScript` is a heuristic: a long brief with three quoted phrases that is not a script would skip the generated one.
- The script adds one API request (about 20–60 s) to each creative edit.

## Notes for the next agent

- Line indices in the script are 1-based for reading, but the model's `line` field is 0-based.
- If edits get cluttered again, check `BEATS.md` in the Boat log (the worker prints the script) before changing the skill.
