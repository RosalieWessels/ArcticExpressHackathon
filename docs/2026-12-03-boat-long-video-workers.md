# Larger Boat workers for Studio edits

- **Date:** 2026-12-03
- **Author:** Rosalie
- **Written with:** Codex
- **Branch / PR:** `codex/boat-long-video-workers`
- **Area:** Rosalie's Boat provisioning and worker configuration

## Summary

Studio edits start on Boat's `default` tier, with 4 vCPUs and 8 GB RAM. Deployments can select another tier with `BOAT_WORKER_SIZE`.

## Why

Studio edits around 40 seconds were reported to fail. The provisioning code always used a 2 vCPU, 4 GB VM, which leaves less headroom for HyperFrames, FFmpeg, and face tracking as footage length or resolution increases.

## What changed

`lib/editing/boat.ts` validates the server-side override against the installed Boat SDK's supported VM types before provisioning. Studio jobs use the larger tier by default, and standalone file edits keep their existing small tier by default.

## How to run and test

`npm run typecheck` and `npm run build` passed. A configuration check verified that an unsupported tier is rejected before provisioning.

A live smoke test dispatched the Studio worker to a `default` VM and supplied a synthetic 40-second 1080×1920 clip with a tone track over a local tunnel. The worker reported completion after uploading the result. FFprobe measured 40.000 seconds with 1,200 H.264 frames and AAC audio, and FFmpeg decoded both streams without errors. The VM was stopped by test cleanup.

## Setup outside the repo

Existing Boat credentials are sufficient for the default tier. Set `BOAT_WORKER_SIZE` in the app's server environment or the CLI's `.env.local` if that environment needs a specific tier. The larger tiers are billed at their corresponding Boat rates.

## Decisions and trade-offs

Each job uses one VM and one continuous HyperFrames timeline. Separate jobs can run on separate VMs subject to Boat capacity. Rendering a single job across VMs would need shared access to media and the edit plan, frame-range scheduling, and an ordered final assembly step.

## Open issues and next steps

The original report did not include worker logs or the source clip, so the specific failure remains unconfirmed. The live smoke used the default style and a synthetic clip, so reference and Claude-directed edits on the reported footage still need verification.

## Notes for the next agent

Boat calls its 8 GB tier `default`. The existing 30-minute VM lifetime and worker transfer limits still apply.
