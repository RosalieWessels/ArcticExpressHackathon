# Boat checks for black frames and text collisions

- **Date:** 2026-12-04
- **Author:** Rosalie Wessels
- **Written with:** Codex
- **Branch / PR:** `codex/guard-blank-creative-renders` → `main`
- **Area:** Boat worker, creative edit validation and planned composition

## Summary

Boat checks the exported picture before upload. Creative edits also fall back to a planned edit if their text sits over a detected face or overlaps other text throughout a sustained moment.

## Why

A 19.1-second Arctic Express edit rendered a black B-roll placeholder and its white border over the opening. The B-roll video appeared as intended at 13.2 seconds. The old layout checks passed because the captions stayed readable.

## What changed

- `worker/measure.ts` and `worker/reference-preview.ts` sample the actual MP4 and the prepared opening at four frames per second. A sustained near-black span over visible source footage rejects the render. A rejected creative export uses the existing planned fallback. The planned render must pass the same picture check before it can be uploaded.
- `worker/layout-check.ts` and `worker/creative-edit.ts` enforce HyperFrames' face-overlap findings and sustained text collisions. The existing repair pass can move text before the edit falls back. If a tracked face is present and the face check is incomplete, the creative edit falls back to planned placement.
- `worker/pictures.ts` and the planned composition keep pictures in face-safe cards and omit captions or pictures when all supported positions would cover the face. The creative editing instructions keep uploaded footage visible and allow full-frame cuts to uploaded B-roll.

## How to run and test

- Run `node --experimental-strip-types --test worker/render-check.test.ts` and `npm run typecheck`.
- The tests cover a black field with a white outline, a brief dark transition, intentionally dark source footage, a visible cutaway, reported face and text collisions, and the planned layout when there is no safe place for a caption or photo.
- The picture check rejected the affected Firebase render using another edit from the same uploaded clips as its visible control. The control passed when checked against itself.
- A headless HyperFrames run using a held frame from the repository's sample footage flagged stacked labels placed over a face. A label placed clear of the face passed.
- A new end-to-end edit on Boat was outside this verification.

## Setup outside the repo

None. The check uses FFmpeg and the existing HyperFrames version. HyperFrames can populate its OpenCV cache when it first checks text against video faces.

## Decisions and trade-offs

The blank-picture check compares luminance against the source. It allows clear B-roll cuts even when their content differs entirely from the speaker shot. It also allows fades shorter than 1.5 seconds and source footage that starts or becomes dark. The threshold is meant to catch a near-black render, so a predominantly dark replacement held over well-lit source footage can still trigger fallback.

## Open issues and next steps

Check the Firebase Storage log from a live Boat edit after deployment to verify face-check availability on the production snapshot. Face coverage depends on the detector and the sampled frames.

## Notes for the next agent

Keep the picture check after audio muxing and before upload, so it reads the same MP4 Studio will play. Keep the fallback inside the creative render attempt so a rejected creative export cannot publish as a completed job.
