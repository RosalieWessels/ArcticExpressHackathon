# Style library: no more stuck "Downloading…" uploads

- **Date:** 2026-12-03
- **Author:** Sangeeths
- **Written with:** Claude Code
- **Branch / PR:** `fix/library-stuck-upload`
- **Area:** `components/library/style-library.tsx` (style library page)

## Summary

A failed or abandoned file upload in the style library no longer shows "Downloading…" forever or makes the page poll `/api/library` every 1.5 seconds. Failed uploads now remove their placeholder and say why. Uploads that never finished (for example, the tab closed mid-upload) show as **Incomplete** with a hint to remove them and upload the file again.

## Why

`POST /api/library/uploads` saves a not-ready placeholder asset before the browser PUTs the file. The page treated every not-ready asset without an error as "importing", which only makes sense for link imports: the server finishes those in the background. When an upload's PUT failed, the placeholder stayed. It showed "Downloading…", kept the page polling indefinitely, and took one of the library's 30 slots.

## What changed

- `isImporting` only counts link imports (assets with `sourceUrl`), so only they trigger polling.
- New `isIncomplete`: a not-ready file upload without an error. It shows an **Incomplete** chip and a hint instead of "Downloading…".
- `upload()` now reads the asset from the upload ticket. When the PUT fails it deletes that placeholder (best effort) and shows the server's error message. A network failure shows "Check your connection and try again." The file stays selected, so retrying is one click.
- While this tab uploads a file, its entry shows **Uploading…**. Otherwise a link import's polling could load the placeholder and call it incomplete mid-upload.

## How to run and test

- Ran `npm run typecheck`.
- Mock demo (`MOCK_MODE=true`) on a local dev server, in Chrome:
  - Created a placeholder with `POST /api/library/uploads` and sent no PUT. The page showed it as Incomplete with the hint, and made no further `/api/library` requests over 6 seconds. Before the fix it polled every 1.5 seconds.
  - Made the page's `fetch` return a 503 with a JSON error for the upload PUT. The page showed "The video upload failed: Simulated storage outage." and the placeholder was deleted (`GET /api/library` no longer listed it).
  - Made the PUT reject with a `TypeError`. The page showed the connection message and the placeholder was deleted.
  - Delayed the PUT by 8 seconds while a YouTube link imported. The upload showed "Uploading…" and the link "Downloading…", and both ended as "Saved".
  - A normal upload still ends as "Saved".
- I did not test with Firebase Storage. There, `GET /api/library` confirms an upload by checking that the object exists, and that runs right after a successful PUT, as before.

## Setup outside the repo

None.

## Decisions and trade-offs

- The fix is in the client only. A server-side cleanup of old placeholders (for example, removing not-ready uploads after an hour) would also handle uploads abandoned in other tabs. It needs a timestamp policy, though, and the visible **Incomplete** state with a Remove button is enough for now.
- Deleting the placeholder is best effort. If that DELETE fails too, the entry shows as Incomplete and can be removed by hand.

## Open issues and next steps

- Incomplete uploads still count toward the 30-item library limit and the "N saved" counter until they're removed.
- The Studio's media bin and the content library have their own upload code. I did not check whether they have the same problem.

## Notes for the next agent

Link imports become ready on the server (`lib/storage/links.ts`). File uploads become ready when their bytes arrive: in memory mode during the PUT itself, in Firebase mode when `confirmUploaded` sees the object. Only the first kind is worth polling for. In local dev, `APP_BASE_URL` must match the dev server's port, or upload PUTs go to another server and fail. That was the original way to reproduce this bug.
