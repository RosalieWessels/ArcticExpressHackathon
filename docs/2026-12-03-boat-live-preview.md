# Live previews for Boat edits

- **Date:** 2026-12-03
- **Author:** Rosalie
- **Written with:** Codex
- **Branch / PR:** `codex/boat-live-preview`
- **Area:** Boat worker, job callbacks, Firebase Storage, Studio monitor

## Summary

The Studio monitor can show a frame from the uploaded footage during transcription, then a still of the captioned composition during rendering. The normal video player takes over after the MP4 is ready.

## Why

Creators can see the work on their own footage before the final video arrives.

## What changed

- Boat publishes a source JPEG and a JPEG taken from the same HyperFrames composition used for the final render. The snapshot is taken inside the first visible caption, or the opening label when present without captions.
- The backend provides per-job signed image uploads and publishes only the current frame type in the job event. The Studio fetches a signed image URL through an authenticated route scoped to the job owner.
- Rosalie owns the worker, Oljen owns the signing and job API, and Christian owns the Studio monitor.

## How to run and test

Start the studio in Firebase and Boat mode, enter edit directions, and upload a short clip with speech. The monitor should show the source frame, the captioned frame, and the finished player in that order. Run `npm run typecheck` and `npm run build` to verify the integration.

The live smoke test downloaded the source JPEG during transcription, the captioned JPEG during rendering, and the completed MP4. The preview endpoint rejected an anonymous request and stopped issuing frame URLs after completion.

## Setup outside the repo

Use the existing Firebase Storage and Boat setup and a reachable HTTPS callback. The worker uses the pinned HyperFrames CLI and requires no additional service credentials.

## Decisions and trade-offs

Snapshot publication is best effort. The worker continues the final render when taking or uploading a snapshot fails. Jobs without a visible caption or opening label can show just the source frame.

## Open issues and next steps

The images remain in the owner's Storage folder under `previews/{jobId}` after the job ends. The Studio stops issuing new preview URLs when the job ends.

## Notes for the next agent

The optional callback field is `preview: "source" | "styled"`. It uses the same authenticated callback as other progress. The preview route is `GET /api/jobs/:jobId/preview`. Its signed URLs carry access to the images and should stay out of logs.
