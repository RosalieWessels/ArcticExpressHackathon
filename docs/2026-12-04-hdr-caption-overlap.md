# Preserve caption timing when source footage is HDR

- **Date:** 2026-12-04
- **Author:** Rosalie Wessels
- **Written with:** Codex
- **Branch / PR:** `codex/fix-hdr-layer-overlap` → `main`
- **Area:** Boat worker, HyperFrames export and layout diagnostics

## Summary

Studio's HyperFrames exports use SDR, including jobs with HDR source footage or B-roll. This avoids the HyperFrames 0.10.8 layer mask that can expose content the composition hides.

## Why

The Day 2 Reel and Day 2 Reel #2 exports both used HLG HDR. The second job ran the updated layout gate and passed. Their saved compositions switched captions and overlays on and off with GSAP visibility. HyperFrames' HDR path captures DOM layers separately and forces selected elements and their descendants visible during capture. The browser-based layout check did not use that export path.

## What changed

- `worker/reference-preview.ts` passes `--sdr` to HyperFrames when exporting creative and planned Studio edits.
- `worker/layout-check.ts` treats a timeline script error without an element selector as blocking. This covers a separate way a broken timeline can get through preflight.

## How to run and test

- `npm run typecheck` and `node --experimental-strip-types --test worker/render-check.test.ts` pass.
- FFprobe identified both affected stored exports as HEVC with BT.2020 primaries and HLG transfer.
- A local HyperFrames 0.10.8 reproduction used HLG source footage and two captions scheduled at different times in the same location. The default HDR render showed the second caption's blue backing at both 0.5 and 1.5 seconds. The same composition rendered with `--sdr` showed the first caption's red backing at 0.5 seconds and the second caption at 1.5 seconds.
- A new live Boat job and replacement exports for the two affected versions were outside this verification.

## Setup outside the repo

None.

## Decisions and trade-offs

Use the SDR compositor for Studio delivery until the HDR renderer can preserve authored visibility. This changes the exported dynamic range for HDR footage and retains the uploaded clips.

## Open issues and next steps

After deployment, verify a full edit with a mix of HDR and SDR footage on Boat and check its captions, B-roll and color. Revisit HDR export once the compositor can render this fixture without exposing future layers.

## Notes for the next agent

A clean `hyperframes check` report is not proof that the HDR compositor honors the same visibility. Compare the finished MP4 on both sides of a caption or overlay cue.
