# Suggestions replace Roast mode: real measurements, pluggable checks, fixes you can apply

- **Date:** 2026-12-04
- **Author:** Sangeeths
- **Written with:** Claude Code
- **Branch / PR:** `feature/suggestions`, based on `main` at 084a266
- **Area:** `lib/suggestions` (was `lib/roast`), `app/api/suggestions` (was `app/api/roast`), `types`, `lib/schemas`, `lib/mcp`, `lib/creem` (cost kind), the studio's Suggestions tool (`components/studio`, Christian's area); comment-only edits in `lib/jobs` (Oljen) and `worker/` (Rosalie)

## Summary

Roast mode is now **Suggestions**. It is a review of a video that gives usable suggestions instead of jokes. It measures the actual file, runs independent checks against benchmarks, and returns suggestions. Each suggestion has a moment, the evidence and target, a severity and a fix. A fix is either **apply** (a revision can make it) or **manual** (an exact step the creator does in another app, such as a trim with timestamps).

In the studio, the **Suggestions** tool (lightbulb icon) ticks every apply fix by default. **Apply N fixes** starts a revision whose brief contains only the chosen fixes. Nothing is canned: every finding comes from a number measured on that video or from the version's own edit plan. This doc supersedes the 2026-12-03 roast docs.

## Why

The old roast had two problems:

- **It wasn't grounded.** Without an API key it returned template jokes. In demo mode it roasted numbers made up from a hash of the asset ID.
- **Its fixes weren't usable.** It asked for things the Boat renderer can't do: trim, normalize loudness, reframe, shorten. The renderer keeps the source's timeline, frame and audio. **Fix it** therefore sent a brief the editor could not carry out, and could fail with "The revision produced the same caption and overlay settings".

The creator also asked for the feature to be called Suggestions, not Roast.

## What changed

The review is a pipeline of separate modules, so each step can be swapped or extended on its own.

1. **Measure** (`lib/suggestions/measure.ts`, `readyAnalysis` in `lib/suggestions/index.ts`):
   - The provider chain is: the Boat worker's measurements, then **FFmpeg on the app server**, then demo numbers.
   - The server path runs the worker's own `measureVideo`, plus `silencedetect` and an audio-track probe. It is saved as an analysis with `source: "server"`, so a second request reuses it.
   - It works for uploads, library clips and versions made before worker measuring existed. In memory mode it reads the bytes from memory. With Firebase it reads the signed URL.
   - It is free. Demo numbers are used only when FFmpeg is missing.
2. **Signals** (`lib/suggestions/signals.ts`): one normalized view of the video that every check reads. It joins the measurements with what Atelier put in the edit: the version's caption plan (hook title, opening motion, punch-ins, graphics, photos, B-roll cutaways), placed in time through the transcript's words. It also holds silences, when speech starts, and a time-ordered list of on-screen changes.
3. **Checks** (`lib/suggestions/checks/*.ts`, registered in `checks/index.ts`): 15 small rules.
   - **Hook:** first on-screen change, hook title, late speech, warm-up words.
   - **Pacing:** static stretches or change rate, dead air, speech rate.
   - **Sound:** track present, loudness.
   - **Framing:** aspect ratio, resolution.
   - **Length.**
   - **Captions:** readability.
   - **Ending:** call to action.
   - **Visuals:** unused B-roll.

   A check with missing data says why, and the studio shows that under **Not checked**. A `supersededBy` rule drops a general finding when a more specific one covers it, so the revision brief never asks twice.
4. **Benchmarks** (`lib/suggestions/benchmarks.ts`): every target lives in one table.
   - The defaults are the editor's own rules from `worker/skills/reel-editing.md`: hook in 2 s, a change every 5 s, −14 LUFS, 30–45 s.
   - A project's saved style overrides them, and the evidence then says "(your own style)".
5. **Write-up** (`lib/suggestions/synthesize.ts`), only with `ANTHROPIC_API_KEY`:
   - Claude makes findings specific (for example the actual hook-title words from the transcript) and ranks them.
   - It may add up to 3 ideas. Each must use an editor capability, sit inside the video and cite its evidence.
   - It sees a real contact sheet made with FFmpeg.
   - `mergeSynthesis` keeps the facts: Claude can't change a finding's severity, moment, evidence or fix mode, and can't drop a finding.
   - It costs 1 credit, returned on failure.
6. **Engine** (`lib/suggestions/engine.ts`): the `Check` contract, `capabilityNotes` (what a revision can change), `runChecks`, a score computed from severities, `revisionBrief(selected)` (shared by the server and the studio), and a plain headline and voiceover.
7. **Renames:**

   | Before | After |
   | --- | --- |
   | `Roast` | `SuggestionReport` |
   | `RoastSuggestion` | `Suggestion` |
   | `RoastTarget` / `roastTargets` | `SuggestionTarget` / `suggestionTargets` |
   | `RoastCoverage` | `SuggestionCoverage` |
   | `roastVideo` / `roastAvailability` | `suggestionsFor` / `suggestionsAvailability` |
   | `roastInput` | `suggestionsInput` |
   | `/api/roast` | `/api/suggestions` (the old route now returns 404) |
   | MCP tool `roast_video` | `suggest_improvements` |
   | `estimate_cost` kind `"roast"` | `"suggestions"` |
   | `roastCredits` / `jobCosts.roast` | `suggestionsCredits` / `jobCosts.suggestions` |
   | Studio tool "Roast", `roast-panel.tsx` | "Suggestions", `suggestions-panel.tsx` |
   | Audio tool's "Roast voiceover" | "Suggestions script" |

   The **heat** option (mild, medium, extra crispy) is gone. It only set the joke voice. A stray `heat` field in a request is ignored, so old callers don't break.
8. **Types** (`types/index.ts`):
   - `SuggestionReport` has `suggestions`, `strengths`, `coverage` and `source: "claude" | "rules"`.
   - `MediaAnalysis` gains `source: "server"`, `hasAudio` and `silences`.
9. **Studio** (`components/studio/suggestions-panel.tsx`):
   - It shows the score chip, where the measurements came from, and **Atelier can fix these** (checkboxes, with **Apply N fixes**).
   - **Do these yourself** lists the manual steps. **Keep** lists the measured strengths, and **Not checked** lists the areas it could not check.
   - Timestamp chips seek the player, and **Read it aloud** is kept.
   - Timeline markers come from `suggestions`.

## How to run and test

- **Typecheck:** `tsc` is clean on the source, rebased onto `main` at 084a266 (Claude Code planner, image overlays, live Creem). The Boat worker still measures every finished edit in `boat-entry.ts` whichever planner runs, so new versions keep their measurements. `npm run typecheck` additionally reports `.next/dev/types/app/api/roast/route.ts`, a stale file a running `next dev` generated for the old route. It goes away when that dev server is restarted.
- **Engine test**, 57 assertions before the rebase and 31 consolidated assertions after it, all passing. It is a throwaway script, not in the repo. Its fixtures were made with FFmpeg and macOS `say`, and it calls the real `measureOnServer` through in-memory storage:
  - **Weak fixture:** 70 s, 1920×1080, 2.5 s silent start, a 2.2 s pause, about −35 LUFS, one static shot. It returned exactly late speech (2.7 s), static 0–70 s, too quiet (−35.3 LUFS), 16:9, dead air at 0:06.6 (2.2 s) and too long. Score 1.
  - **Strong fixture:** 16 s, 1080×1920, a cut every 2 s, speech from 0.15 s, −14 LUFS. It returned no findings and measured strengths. Score 10.
  - **A version with a transcript and a caption plan:**
    - It found a missing hook title (quoting the first line), warm-up words (cut point on "minus"), small and light captions, no call to action, and a static stretch whose fix cuts to the project's B-roll.
    - The brief asks for the title once and for B-roll once.
  - **Saved style:** a 16:9, 90 s style removes the aspect and length findings.
  - **Claude merge, with a stubbed response:** facts stay measured, unknown ids are ignored, and out-of-range, uncited or impossible (B-roll without B-roll) ideas are refused.
- **HTTP**, against a separate demo-mode dev server:
  - `/api/roast` returns 404, and `GET /api/suggestions` returns `{available: true, credits: 0}`.
  - `POST /api/suggestions` on the uploaded weak fixture returned the measured findings in about 1.2 s and spent no credits.
- **Studio in headless Chrome**, driven over the DevTools protocol:
  - The tool bar shows **Suggestions** with no tone picker. The panel heading is "Suggestions for version 1", and the button says **Get suggestions** and "Free".
  - Unticking the only apply fix made **Apply 0 fixes** disabled. The timestamp chip seeked.
  - **Apply 1 fix** sent a revision of version 1 with only that fix in the brief. Version 2 completed, and credits went 500 → 490 for the two edits.
  - No console errors or exceptions.
  - This run used `CREEM_WALLET=off`. An earlier run against the Creem test wallet used up its test credits.
- **Not verified:**
  - **The Claude write-up against the real API.** No key was available. Run it once with a key before the demo.
  - **Server measurement of a Firebase signed URL.** The deployed server needs FFmpeg.
  - **The `suggest_improvements` MCP tool.** It calls the same `suggestionsFor`, but was not called over MCP.

## Setup outside the repo

- **FFmpeg and FFprobe on the app server** turn on real measurement.
- **`SUGGESTIONS_SERVER_MEASURE=off`** turns server measurement off.
- **`ANTHROPIC_API_KEY`** (existing) turns on Claude's write-up.
- **Connected Claude clients:** they should rediscover tools, because `roast_video` is now `suggest_improvements`.

## Decisions and trade-offs

- **Checks first, LLM second.** Measurements and rules find the problems deterministically, and Claude only makes them specific and ranks them. This is the grounded-review pattern code-review tools use when they pair static analysis with LLM explanations. Results are never invented, work free without a key, and can be tested.
- **Fixes are capability-checked.** **Apply** is offered only for changes the renderer can make (`editorCapabilities`). Trims, loudness, reframing and length are manual, with exact timestamps.
- **The benchmarks are the editor's own rules**, so suggestions and editor never disagree, and the creator's style overrides them.
- **The score comes from severities, not from Claude**, so the same video gets the same score.
- **Full rename rather than a UI-only rename.** The code had not shipped, so renaming the module, types, route and MCP tool now avoids a permanent split between "roast" in code and "suggestions" on screen.
- **Word times are estimated** by spreading each transcript line's words evenly, because the stored transcript is grouped into lines.

## Open issues and next steps

- **Transcripts on the server.** Server measurement has no speech-to-text, so the warm-up, speech-rate and ending checks need the Boat worker's transcript. A Whisper step or a Boat analysis job would cover uploads.
- **Word timings from the worker** would replace the estimate (Rosalie).
- **History.** Suggestions aren't stored. Storing them would let the studio show "fixed 3 of 4" between versions.
- **Manual fixes Atelier could do.** Trimming needs a render path that cuts time (render-mode `EditPlan`). When Boat supports it, move those checks' fixes to apply.
- **Christian:** the studio tool, its label and icon, and the panel layout changed.
- **Not in this change:** someone's uncommitted studio work was in the same checkout: removing the Revise and Versions tools, deleting `VersionsPanel`, and making AI edit open a revision of the selected version. It touches the same files, but it was left out of this commit and stays in the working tree for its author.

## Notes for the next agent

- **Adding a check:** add a file under `lib/suggestions/checks/`, return `finding(...)` objects with a fix from `apply(capability, …)` or `manual(…)`, and register it in `checks/index.ts`. Put thresholds in `benchmarks.ts`.
- **New data source:** map it in `buildSignals`. Checks must not read raw records.
- **The renderer gains an ability:** add it to `editorCapabilities` and `capabilityNotes`, then switch the relevant checks from `manual` to `apply`.
- **Keep `mergeSynthesis` strict.** It is what stops the language model from inventing facts.
- **`revisionBrief` is imported by the client panel**, so `lib/suggestions/engine.ts` must keep only type imports from server modules.
