# Start Studio edits on click

- **Date:** 2026-12-03
- **Author:** Rosalie
- **Written with:** Codex
- **Branch / PR:** `codex/manual-studio-edits`
- **Area:** Studio UI (Christian), upload and job APIs (Oljen), and Boat dispatch (Rosalie)

## Summary

Studio saves uploaded clips, B-roll, and style references. The creator writes direction and clicks **Start edit** to queue the edit and spend credits.

## Why

An edit previously started for each new footage upload. Creators need time to assemble the project's footage and references and finish their brief.

## What changed

- Upload completion checks project ownership and confirms Storage received the media. Its response contains the ready asset.
- Studio adds the asset to the media panel. **Start edit** submits the brief and selected media to the jobs endpoint.
- The server no longer reads `AUTO_EDIT_UPLOADS`. It uses the standard job submission path for explicit edit requests.

## How to run and test

`npm run typecheck` passed. A route-level smoke check with in-memory storage verified that clip, B-roll, and reference uploads leave the job list and credit balance untouched. It also confirmed that an explicit request creates one job, debits five credits, and returns the mock MP4. Live Firebase and Boat rendering were outside the check.

## Setup outside the repo

None.

## Decisions and trade-offs

Upload confirmation enforces the behavior on the server. Older Studio tabs can still submit their upload completion payload and receive the ready asset.

## Open issues and next steps

None known.

## Notes for the next agent

This supersedes the upload-triggered dispatch described in the earlier Boat and Studio notes. Job lookup still accepts existing jobs created by the earlier flow.
