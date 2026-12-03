# Recover stalled Boat edits in Studio

- **Date:** 2026-12-03
- **Author:** Rosalie
- **Written with:** Codex
- **Branch / PR:** `codex/studio-upload-job-recovery`
- **Area:** Studio media bin, job progress, Boat callbacks

## Summary

Show confirmed uploads immediately and move a job out of the starting state when Boat confirms its worker exited. A retry can reuse the failed job's saved clip.

## Why

A confirmed Firebase upload started a Boat worker that exited before its first progress update reached Firestore. The Studio kept showing 0%. The browser upload path also waited for the optional local thumbnail before showing the uploaded clip.

## What changed

- Once Storage confirms the upload, Studio updates the media bin and adds thumbnail metadata separately. Active Studio polling retries after a transient project request failure.
- The project and job status endpoints check Boat when an active execution goes quiet. A known worker exit uses the same terminal job transaction and credit refund as a failed worker callback.
- If the callback is unavailable, Boat continues the edit and writes the event to its command output. Studio can recover that event on the next status check. Recovered completion still requires the expected uploaded output.
- Selecting a failed version with a ready source clip lets the user start a new edit against that clip, even when the project contains other footage.
- Studio shows a source selector for manual Boat edits when a project has multiple clips. The default is the retry or revision source when available, otherwise the newest main clip. Requests that omit a source in a project with multiple ready clips receive a clear error before credits are reserved or Boat is called.
- Changes touch Rosalie's Boat worker, Oljen's job service, and Christian's Studio.

## How to run and test

Run `npm run typecheck` and `npm run build`. The development checkout reconciled a real stopped Boat job, preserved its ready asset, and recorded one five-credit refund. An isolated memory-mode check verified that the retry retains the selected clip in a project with multiple assets and rejects an unrelated asset ID.

After replacing a failed local callback tunnel, a live manual edit of a saved clip reported progress and delivered the finished MP4. The source frame arrived during testing. The intermediate styled frame did not appear on that run.

A subsequent live test used two ready clips and a deliberately unreachable callback URL. The API rejected the request without a clip selection. With one clip selected, Studio recovered rendering progress and completion from Boat and downloaded the MP4. The fallback can skip intermediate preview frames between status checks.

## Setup outside the repo

The existing Boat and Firebase credentials and public HTTPS callback URL still apply. No new environment variables are required.

## Decisions and trade-offs

Boat callbacks remain the primary progress mechanism. A status read probes an execution after 30 seconds without an update and shares the probe result briefly within the server process. Transient Boat API failures leave the job unchanged.

## Open issues and next steps

This covers a job that has a recorded execution ID. A web process that exits before recording the execution may still leave a queued job without an execution ID.

## Notes for the next agent

An optional `sourceAssetId` on a portal edit request narrows the edit to ready footage in the owned project. Automatic jobs still use their existing per-upload idempotency key.
