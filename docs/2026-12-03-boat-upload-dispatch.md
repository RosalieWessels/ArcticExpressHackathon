# Boat editing and automatic upload dispatch

- **Date:** 2026-12-03
- **Author:** Rosalie
- **Written with:** Codex
- **Branch / PR:** `codex/boat-upload-dispatch`
- **Area:** `lib/editing`, `worker`, CLI, upload completion, jobs, and project editor

## Summary

A confirmed raw-footage upload in the portal can start one editing job on Boat. The editing CLI also runs standalone FFmpeg previews and Claude-directed reference previews using Faster-Whisper and HyperFrames.

## Why

The editor needed a way to confirm that a direct-to-Storage browser upload reached Firebase, queue an edit once, and return a result without keeping the browser upload request open throughout the render.

## What changed

- The portal shows the credit cost before upload. After the signed PUT succeeds, it calls `POST /api/uploads/:assetId/complete` and presents the job under Video versions. Reference uploads only register the asset.
- The completion route verifies project ownership and object readiness. A fixed job ID per uploaded asset and an atomic store claim prevent repeated confirmations from provisioning a second VM or charging again.
- Next.js schedules provisioning after the response. The job service uses the existing signed media URLs, records the Boat execution ID, and stops the VM after a terminal callback. Boat's TTL covers missed cleanup.
- `npm run edit:boat` runs either a single-clip FFmpeg render or a standalone Claude preview. For a reference match, the worker samples the two clips, transcribes the opening with Faster-Whisper, asks Claude for a caption style, and renders with HyperFrames.
- Cross-area changes touch Oljen's upload, jobs, and storage integration and Christian's project editor. The existing billing service still owns the debit and refund.

## How to run and test

- `npm run typecheck` and `npm run build`.
- Portal smoke test with memory data, mock editor, and `AUTO_EDIT_UPLOADS=true`: incomplete uploads returned 409, references registered without a job, concurrent completion requests shared one job and one debit, and the worker returned a signed MP4.
- Tested standalone Boat renders with Firebase download URLs, including a verified five-second reference-style MP4 generated with Claude, Faster-Whisper, and HyperFrames.
- The full portal-to-Firebase-to-Boat flow still needs a live smoke test with Firebase Admin credentials and a reachable HTTPS callback.

## Setup outside the repo

For live portal dispatch, configure Firebase Admin and browser Storage CORS, `DATA_MODE=firebase`, `AUTH_MODE=firebase`, `NEXT_PUBLIC_AUTH_MODE=firebase`, `EDITOR_MODE=boat`, a public HTTPS `APP_BASE_URL`, and `BOAT_API_KEY`. The standalone Claude CLI additionally needs `ANTHROPIC_API_KEY`. Ask Rosalie for Boat setup or Oljen for Firebase setup. The README has the commands.

## Decisions and trade-offs

An explicit upload completion request lets the backend verify ownership and Storage state while keeping the browser's signed upload path. The automatic portal edit uses the existing single-clip FFmpeg baseline. Reference matching runs through the standalone CLI.

## Open issues and next steps

- Run a live portal smoke test and verify terminal cleanup against Firebase and Boat.
- Next.js background dispatch is best effort. A web process exit can leave a job queued before a VM is provisioned.
- Connect the Claude reference workflow to project jobs and persist a per-creator style when that workflow is ready.

## Notes for the next agent

The frontend refreshes job progress from the existing project endpoint. Retries to the upload completion route reuse the current job. Raw assets, rendered media, and Firebase download tokens stay outside Git.
