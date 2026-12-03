# Use the style library in Boat edits

- **Date:** 2026-12-03
- **Author:** Rosalie
- **Written with:** Codex
- **Branch / PR:** `codex/boat-style-library`
- **Area:** Studio, uploads, jobs, library references, and Boat worker

## Summary

Oljen's style library now works with the newer Studio page. Boat jobs use ready reference videos and any selected learned style to decide how to render captions.

## Why

The app already selected and signed library assets, but the Boat adapter discarded their URLs. The older project editor also no longer served the Studio route.

## What changed

- The Studio shows pending and failed project reference links and exposes the library opt-out for manual edits. Automatic edits keep using the library by default.
- The job service sends only ready, owner-scoped references. It includes project references for automatic uploads and keeps room for library entries when both kinds are present.
- The Boat adapter passes signed URLs and an applicable saved style fingerprint to the worker. The worker samples up to five references, transcribes the raw clip, asks Claude for a constrained caption style, and renders through the existing HyperFrames face and safe-area rules.
- Cross-area integration touches Oljen's reference and job services and Christian's Studio UI.

## How to run and test

- Run `npm run typecheck` and `npm run build`.
- The mock portal smoke test covered library upload and project isolation, unsupported links, no editing charge for reference uploads, and an automatic upload-to-playback job with concurrent completion retries.
- In the Studio, add a project reference link or upload a video in the Style library. Start an edit with the library enabled. The job reports style matching before rendering.
- The Boat SDK boundary was tested with a stubbed SDK, including signed URL and fingerprint delivery. The Firebase-to-Boat portal path still needs a live smoke test.

## Setup outside the repo

Configure Firebase Admin, a public HTTPS callback URL, `BOAT_API_KEY`, and `ANTHROPIC_API_KEY` for live style matching. Ask Oljen about Firebase credentials and Rosalie about worker credentials. Link imports require `yt-dlp` and `ffmpeg` on the web server.

## Decisions and trade-offs

The VM receives signed media URLs and a style snapshot in its private job envelope. The backend retains custody of Storage credentials. A private reference is sampled within a 45-second and 512 MiB download budget. When every sample fails, the worker uses a saved fingerprint if present, or fails the job rather than claiming the style matched.

## Open issues and next steps

- Verify the complete Firebase-to-Boat flow with a real signed-in creator and two distinct style references.
- Cache a learned style to avoid downloading and analyzing the same library videos per edit.
- The Boat caption renderer still handles one footage clip. Rendering arbitrary connector EditPlans is separate work.

## Notes for the next agent

Use the new Studio components for project UI work. Project references and library references are separate ownership-checked asset groups. The shared geometry rules continue to govern all caption placement.
