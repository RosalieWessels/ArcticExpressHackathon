# Send Studio edit direction to Claude on Boat

- **Date:** 2026-12-03
- **Author:** Rosalie
- **Written with:** Codex
- **Branch / PR:** `codex/boat-studio-prompt`
- **Area:** Studio direction, upload completion, jobs, and Boat caption planning

## Summary

Studio instructions now reach Claude before the Boat renderer builds captions. Project references, enabled style-library references, and a selected saved style guide choices the brief leaves open.

## Why

The application already passed the edit brief to the VM, but the worker planned captions using only references and saved style. The automatic upload path also lacked access to the prompt visible in the Studio.

## What changed

- The Studio shares its prompt between the manual edit button and the upload flow. An automatic upload captures the current draft and library checkbox state. A revision draft stays attached to the revision action.
- Upload completion accepts an optional validated brief while remaining compatible with callers that send an empty request body.
- The Boat adapter requests a Claude key for a prompt, reference files, or a style fingerprint. The request contains the creator's brief, sampled media, and the transcript, and the renderer applies the constrained caption-and-opening-label plan.
- Cross-area changes touch Christian's Studio and Oljen's upload completion and job services.

## How to run and test

- Run `npm run build` and `npm run typecheck`.
- The mock portal passed upload confirmation with a brief, bodyless completion, rejection of an oversized prompt, and concurrent retries sharing one job and credit debit.
- Stubbed the Boat SDK and Claude request to assert that prompts and reference frames are combined, a prompt alone invokes Claude, and an automatic job without a prompt or style still provisions without a Claude key.
- A live local test verified Firebase password sign-in, signed uploads for footage and a style reference, automatic Boat dispatch with a Studio brief, progress callbacks, and download of the finished five-second MP4.

## Setup outside the repo

Set server-side Firebase Admin credentials, a reachable HTTPS `APP_BASE_URL`, and the existing Firebase auth, data, and Boat mode flags described in the README. `ANTHROPIC_API_KEY` and `BOAT_API_KEY` stay in the server environment.

## Decisions and trade-offs

Creator instructions govern supported caption and opening-label decisions. References fill in unspecified choices. Face placement, safe areas, and caption readability remain renderer constraints. Automatic jobs preserve the first confirmed brief for idempotency.

## Open issues and next steps

- A silent test clip stopped at transcription. The successful live test used a clip with spoken audio.
- Add cut, B-roll, and audio planning in a separate renderer change.

## Notes for the next agent

A bodyless upload completion remains valid. A prompt entered before an automatic upload belongs to that upload; for another render, use Start edit or Revise.
