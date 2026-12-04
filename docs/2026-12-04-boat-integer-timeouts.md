# Use integer timeouts in the Boat editor

- **Date** 2026-12-04
- **Author** Rosalie Wessels
- **Written with** Codex
- **Branch** `codex/boat-integer-timeouts`
- **Area** Boat editing worker

## Summary

Claude Code and HyperFrames now receive whole-millisecond timeouts. Studio edits can proceed through planning and rendering when the job clock has sub-millisecond precision.

## Why

The job deadline is derived from `process.uptime()`, which can produce a fractional millisecond. Node rejected that value when the worker tried to launch Claude Code. The fallback renderer calculated its timeout from the same clock and failed before HyperFrames started.

## What changed

- `worker/creative-edit.ts` rounds down the remaining time before calling `AbortSignal.timeout`.
- `worker/reference-preview.ts` rounds down the render timeout before calling `execFile`. This covers both the shared job deadline and a timeout calculated from the clip duration.

## How to run and test

`npm run typecheck` passed in a clean copy of the checkout. A local smoke test used real Node child processes with stand-ins for Claude Code and HyperFrames. It verified Claude Code startup with a fractional deadline and produced an MP4 with FFmpeg for both deadline-based and duration-based render timeouts. To verify on Boat, start a Studio edit on the deployed branch and check that it reaches the finished video.

## Setup outside the repo

None.

## Decisions and trade-offs

Round at the Node API boundaries to keep the shared job clock precise. Rounding down preserves the time budget and both existing minimums.

## Open issues and next steps

End-to-end verification of the fix on the deployed Boat worker is pending.

## Notes for the next agent

Boat stops the disposable VM after a terminal job callback. Capture useful error details before reporting a failed job, because the sandbox uses `snapshots: false`.
