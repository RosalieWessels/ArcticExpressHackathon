# Readability check for creative edits: no stacked captions or text over photos

- **Date:** 2026-12-04
- **Author:** Rosalie
- **Written with:** Claude Code
- **Branch / PR:** pushed straight to `main` at the user's request
- **Area:** Claude Code creative edit (`worker/layout-check.ts`, `worker/creative-edit.ts`, `worker/skills/creative-edit.md`), Boat file list (`lib/editing/boat.ts`)

## Summary

Creative edits now pass a readability check built on `hyperframes check` before they render. It catches text blocks that overlap each other (stacked caption chunks, two caption systems) and text that can't be read against what is behind it (a headline printed over a photo card).
- **For Claude Code:** it runs the check itself as `bin/check` and must get it clean.
- **In the worker:** the worker runs it again after Claude Code finishes. If problems remain and there is time, Claude Code gets one short session to fix exactly those findings. The fix is kept only if it leaves fewer problems.

Also fixes `bin/hf` in the workspace, which never worked on Boat.

## Why

The first good creative edit had unreadable moments:
- several caption chunks printed over each other ("iscompipelinetion,") under a second, two-tier caption layer;
- "200 BUILDERS" printed across photo cards, with a letter-spaced title peeking out behind them.

Claude Code's visual review missed these.

## What changed

- **`worker/layout-check.ts` (new):**
  - `layoutCheck` runs `hyperframes check --json --no-craft`, sampling about every 0.33 s (9–240 samples), with a 150 s budget.
  - It keeps two kinds of finding as blocking:
    - `content_overlap` errors held for at least 0.2 s (shorter ones are crossfades);
    - `contrast_aa_failure` errors.
  - `outside_safe_zone` findings come back as advice only.
  - `describeFindings` writes one line per finding.
  - Run directly, the file is the `bin/check` CLI, and exits 1 when anything blocks.
- **`worker/creative-edit.ts`:**
  - The Claude Code process code moved into `runClaude(input, config, prompt, deadline, limits)`.
  - `runCreativeEdit` keeps 7 minutes back when it has at least 16, then calls `fixReadability`.
  - **`fixReadability`:**
    - checks the composition and logs the result;
    - with at least 3 minutes left, runs a fix session (60 turns, $6) with the findings and the rules;
    - re-checks, and keeps the fix only when it has fewer blocking findings;
    - otherwise restores the checked composition.
  - New `bin/check`, listed in `EDIT.md`.
  - **`shellCommand` now starts with `env`:** `bin/hf` was `exec DO_NOT_TRACK=1 …`, which bash rejects. So `bin/hf lint` and `bin/hf measure` failed on the VM, where the command always carries environment variables.
- **`worker/skills/creative-edit.md`:**
  - Step 7 runs `bin/check` before lint.
  - New hard rule "Every word on screen must be readable":
    - one caption system;
    - one caption chunk at a time;
    - no text on text;
    - no text straight over photos or busy footage without its own backing;
    - a new overlay replaces the old one in its zone.
- **`lib/editing/boat.ts`:** ships `layout-check.ts`.

## How to run and test

- **Typecheck and build pass,** and every worker import is shipped.
- **`bin/check` on a test page** with two overlapping captions and a yellow headline over an image found both: "text overlaps", and "Contrast is 2.09:1; WCAG AA requires 3:1". It took about 4 s.
- **`bin/check` on the clean photo board test** reported no problems (safe-area notes only).
- **Full gate with a stand-in `claude`:**
  - The first session saved two stacked captions.
  - The worker logged "Readability check: 1 problems".
  - The fix session moved one caption, and its `bin/check` was clean.
  - The worker logged "Readability check after the fix: 0 problems" and returned the fixed composition.
- **`bin/hf`** now runs HyperFrames.

**Not tested:** a real Claude Code session on Boat. There is no `ANTHROPIC_API_KEY` or `BOAT_API_KEY` here.

## Setup outside the repo

None.

## Decisions and trade-offs

- **Contrast as the signal for text over images:** `hyperframes check` doesn't flag text over images as a layout overlap. Its contrast pass catches unreadable text on photos, which is the case that matters. A headline that does pass contrast over a card is allowed.
- **Safe-area findings are advice only:** the starter's own captions trip them on small test frames, and a hard block would cost fix sessions on noise.
- **One fix session, short and narrow:** it can't start a redesign, and the checked composition is restored if the fix doesn't help.

## Open issues and next steps

- The planned (API) renderer doesn't run this check. Its layout rules place captions and graphics apart already, but it could log the check too.
- Face overlap is still not checked mechanically.

## Notes for the next agent

- Anything that builds shell scripts from `HyperframesCommand` must go through `shellCommand` (which uses `env`), never `exec VAR=value …`.
- `hyperframes check` exits non-zero when it finds errors. Its JSON report is still on stdout.
