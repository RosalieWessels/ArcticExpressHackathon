# Browser uploads go to the app you're on, even when APP_BASE_URL is a tunnel

- **Date:** 2026-12-04
- **Author:** Christian
- **Written with:** Claude Code
- **Branch / PR:** `christian/brand-deals`
- **Area:** `components/api.ts` (`mediaUrl`), used by the studio, the style library, the content library and the player.

## Summary

In memory storage mode, the server signs media links with `APP_BASE_URL`. With `APP_BASE_URL` set to a public tunnel for Boat, the browser was told to upload clips through that tunnel, and a down tunnel (502) broke every upload with "The upload was interrupted". `mediaUrl` now turns any link to the app's own `/api/uploads/` route into a path on the current origin, so the browser always talks to the app it's open in. Boat still gets the full `APP_BASE_URL` links.

## Why

While testing Boat edits locally, the localhost.run tunnel returned 502 and clip uploads failed in the studio, which kept requesting new upload tickets. The old rewrite only applied when the signed link itself pointed at localhost.

## What changed

- `components/api.ts`: `mediaUrl` returns `pathname + search` for any URL whose path starts with `/api/uploads/`, whatever its host. Other URLs (Firebase Storage signed URLs) are returned unchanged.

## How to run and test

- `npm run typecheck` passes.
- With `APP_BASE_URL=https://<tunnel>` (returning 502), `POST /api/uploads` returned a tunnel URL, and a `PUT` to the same path on `http://localhost:3000` returned 204.
- Not tested: a full Boat edit, which also needs the tunnel to be up so the VM can download media and call back.

## Setup outside the repo

None. Boat edits on a local machine still need a working public tunnel in `APP_BASE_URL`.

## Decisions and trade-offs

- Rewriting on the client keeps one signed URL for both the browser and Boat, instead of signing two URLs on the server.

## Open issues and next steps

- None for this change.

## Notes for the next agent

- `/api/uploads/` is the memory-mode media route; if it moves, update `mediaUrl`.
