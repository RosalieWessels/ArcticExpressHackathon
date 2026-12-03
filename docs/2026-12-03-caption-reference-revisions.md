# Reference-driven captions and revision playback

- **Date:** 2026-12-03
- **Author:** Rosalie
- **Written with:** Codex
- **Branch / PR:** `codex/caption-reference-revisions`
- **Area:** Boat worker, job envelopes and Studio playback

## Summary

Boat samples reference frames across each clip and reports how many selected references reached the caption planner. A revision starts from the selected version’s caption settings or samples its exported video when those settings are unavailable.

## Why

Reference sampling could miss captions after the first few seconds. Adding library references could remove the previous version from the worker’s inputs. A project poll started before submission could also overwrite the newly selected job.

## What changed

- Jobs send up to five ready style references. Project references take priority and available slots go to the style library. Revisions carry the previous version separately and inherit its source clip when known.
- The worker applies the planner’s caption size, weight, grouping, position, colors, treatment and motion. It fits long lines within the safe width. New results store the effective plan and the reference counts. If every selected reference fails to sample, the job reports the failure. A revision that returns the same visible settings as its saved baseline fails through the existing credit refund flow.
- Studio discards project reads that started before an edit or upload updated the project. Selecting a completed version fetches a fresh signed playback URL for its job. Playback errors offer a retry.
- This crosses Rosalie’s Boat worker, Oljen’s job service and Christian’s Studio.

## How to run and test

- Run `npm run typecheck` and `npm run build`.
- An isolated test with memory storage and a stubbed Boat SDK verified legacy video and saved-plan revision inputs, inherited source footage, project and library reference selection, the library opt-out, callback validation and distinct version playback URLs.
- A synthetic video changed visuals six seconds in. The frame sampler passed the late frames to a stubbed Claude call. HyperFrames rendered both caption plans to MP4, and a frame comparison showed the switch from large highlighted words to smaller dark text on a white pill.
- Live Firebase, Claude and Boat were outside this verification.

## Setup outside the repo

The existing Boat, Anthropic and Firebase setup still applies. No new environment variables are needed.

## Decisions and trade-offs

The worker uses six still frames spread across a reference to balance analysis coverage and cost. The saved plan is more precise for revisions than visual inference from a previous export.

## Open issues and next steps

The caption worker supports caption styling, opening labels and picture pop-ups. Timeline changes such as cuts and music still require separate renderer support. Previously exported videos need a new render to show the changes.

## Notes for the next agent

`EditResult.captions` is optional for compatibility with older jobs and other editors. The counts describe reference videos sent to the planner. Signed reference and revision URLs stay in the private worker envelope.
