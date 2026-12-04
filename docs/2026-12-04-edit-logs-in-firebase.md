# Boat edit logs are saved in Firebase Storage, with a View log button for admins

- **Date:** 2026-12-04
- **Author:** Rosalie Wessels
- **Written with:** Claude Code
- **Branch / PR:** pushed straight to `main` (the owner asked for no feature branch)
- **Area:** worker (`boat-entry`), `lib/jobs`, `lib/storage`, studio monitor, admin API

## Summary

Each Boat edit's worker log (everything the worker prints, including Claude Code's tool calls, the beat script and the readability check) is saved to `users/{uid}/logs/{jobId}.txt` in Firebase Storage. Admins see a **View log** button in the top-right of the studio's preview frame for any version. It opens the log in a new tab, and works while the edit runs as well as after it fails or finishes.

## Why

Debugging failed or bad edits needed the Boat log, which could not be pulled once the VM was gone.

## What changed

- `worker/job-log.ts` (new):
  - `startJobLog(url)` copies `console.log/info/warn/error` into a buffer, each line tagged with the seconds since the job started.
  - The buffer is uploaded with PUT to the signed URL every 30 s, and once more on `close()`.
  - Signed-URL query strings and `sk-ant-` keys are stripped from every line.
  - A long log keeps its first 512 KB and its last 4 MB, with a marker where the middle was cut.
- `worker/boat-entry.ts`: starts the log for `job` mode when the job has `logUploadUrl`, and logs the job's mode and instructions. It uploads the log *before* the final completed or failed event, because the app stops the VM as soon as it hears that event.
- `types/index.ts`: `EditJob.logUploadUrl?`.
- `lib/storage/index.ts`: `logObjectKey`, `signedLogUrl` and `hasJobLog`.
- `lib/jobs/index.ts`: signs a PUT URL for the log when the editor is Boat and the data mode is Firebase.
- `lib/editing/boat.ts`: the log URL is checked as a remote URL and passed through the dev tunnel mapping. `job-log.ts` is added to `workerFiles`.
- `app/api/admin/jobs/[jobId]/log/route.ts`: admin only. Returns a signed GET URL, or 404 when no log was saved.
- `components/use-admin.ts`: one shared `/api/admin/access` request. `app-shell.tsx` now uses it too.
- `components/studio/monitor.tsx`: the admin-only `LogButton`.

## How to run and test

- `npm run typecheck`, `npm run build` and the worker imports check pass.
- Local test against an HTTP PUT server:
  - The upload is `text/plain`.
  - Signed URLs and keys are redacted.
  - 60,000 lines get cut to the head and tail with a marker.
  - The "Edit failed" line is included, and nothing after `close()` is recorded.
  - `close()` can be called twice.
- Not verified: a real Boat run writing to the Firebase bucket, and the button in the browser. Try one edit and press **View log**.

## Setup outside the repo

None. It uses the existing Firebase Storage bucket and service account (signed URLs, as for outputs and previews).

## Decisions and trade-offs

- Logs are stored as Storage objects rather than in Firestore: logs can be megabytes, and Firestore documents are capped at 1 MB.
- Logs are viewable by admins only: they hold the creator's instructions and transcript excerpts, and the error details are for us.
- Logs go only to Firebase: memory/demo mode and the reference-task jobs (style library analysis) do not save a log.

## Open issues and next steps

- Logs are not deleted with a project or account. Add `users/{uid}/logs/` to any cleanup, or a bucket lifecycle rule (for example, delete after 30 days).
- Anything a child process writes to stdout without going through `console.*` is not captured.

## Notes for the next agent

- Keep `await log?.close()` before the final `publishEvent`: the VM is stopped on terminal events.
- The signed PUT URL signs `Content-Type: text/plain`; the worker must send exactly that.
