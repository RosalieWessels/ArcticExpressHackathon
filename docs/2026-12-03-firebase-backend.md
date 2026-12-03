# Firebase backend: Auth, Firestore and per-creator Storage

- **Date:** 2026-12-03
- **Author:** Oljen
- **Written with:** Claude Code
- **Branch / PR:** `oljen/firebase-backend`
- **Area:** `lib/firebase`, `lib/projects`, `lib/storage`, `lib/jobs`, API routes (also touches `lib/creem`, `components/api.ts`, `app/layout.tsx`)

## Summary

The backend can now run on the real Firebase project `arcticexpresshackathon`. Creators sign in with email and password, and their projects, uploads, jobs, versions, credit balance, credit ledger and Creem checkouts are saved in Firestore. Videos go straight from the browser to Firebase Storage in one folder per creator. The no-credentials local demo still works unchanged.

## Why

V0 kept everything in one process's memory, so data vanished on restart and every caller was the same demo user. The first backend milestone was upload → stored project → mock job → result on real infrastructure, with each creator's raw footage and reference footage kept apart.

## What changed

- `lib/projects/store.ts`: one async `Store` interface with two implementations: memory (demo) and Firestore. Layout is documented at the top of the file: `users/{uid}` (+ `ledger` subcollection), `projects`, `profiles`, `assets`, `jobs`, `checkouts`, `creemEvents`. Credit changes, job updates and checkout updates run in Firestore transactions.
- `lib/storage/index.ts`: per-creator Storage folders `users/{uid}/raw/`, `users/{uid}/references/` and `users/{uid}/outputs/`. 30-minute V4 signed URLs; browser uploads are capped at 2 GiB (256 MiB in the in-memory demo) with `x-goog-content-length-range`, which is returned in the upload ticket's `headers`. Uploads become `ready` once the object exists (`confirmUploaded`), because the browser uploads directly to the bucket.
- `lib/firebase/admin.ts` (new): Admin SDK from `FIREBASE_SERVICE_ACCOUNT_FILE` or the `FIREBASE_*` variables.
- `lib/firebase/index.ts`: `requireUser` verifies `Authorization: Bearer <Firebase ID token>` when `AUTH_MODE=firebase`. A creator's first request creates their account with 40 welcome credits (ledger entry) and the sample "Arctic field notes" project.
- `lib/config.ts`: `DATA_MODE` (memory|firebase), `AUTH_MODE` (demo|firebase) and `EDITOR_MODE` (mock|boat) switch each boundary on its own; unset values follow `MOCK_MODE`.
- `lib/jobs/index.ts`, `lib/projects/index.ts`: async, use the store. Completion side effects (version asset, profile, restored credits) run once, after the transaction that moved the job to a terminal state.
- `lib/creem/credits.ts`, `lib/creem/index.ts`, `lib/mcp/index.ts`: Sangeeths' Creem work, unchanged in behavior, now async and stored through the `Store` (ledger, checkouts, webhook IDs). Credit fulfillment and refunds are transactional, so a webhook and a read-back can't both grant credits.
- `components/auth-gate.tsx` (new), `app/layout.tsx`, `lib/firebase/client.ts`, `components/api.ts`: minimal sign-in / sign-up screen when `NEXT_PUBLIC_AUTH_MODE=firebase`; `api()` sends the ID token.
- `scripts/firebase-setup.ts` (`npm run firebase:setup`): uploads the sample footage to `demo/sample.mp4` and sets bucket CORS for browser uploads.
- `scripts/firebase-import.ts` (`npm run firebase:import`): lists videos uploaded through the Firebase console and imports one into a creator's project (copies it into their folder and creates the asset record).

## How to run and test

- No credentials: `npm run dev` works as before (memory data, demo user, mock editor).
- Real Firebase: put the service-account key file at `./service-account.json` and the web config in `.env.local` (see `.env.example`), then set `DATA_MODE=firebase`, `AUTH_MODE=firebase`, `NEXT_PUBLIC_AUTH_MODE=firebase`, `EDITOR_MODE=mock`. Run `npm run firebase:setup` once per bucket.
- Verified by script, in both memory and Firestore modes: create project → upload footage and a reference (correct folders) → start edit → progress to completed → signed download of the output → credit ledger shows welcome, edit and a demo pack purchase.
- Verified in the browser: sign-in gate, account creation, dashboard with welcome credits, and a console-uploaded video imported with `firebase:import` appearing in the creator's project.
- Not verified: real Creem test checkouts and webhooks against Firestore (no Creem keys on this machine), the Boat editor, and the MCP endpoint with Firebase auth.

## Setup outside the repo

- Firebase project `arcticexpresshackathon` on the Blaze plan, with Email/Password sign-in, Firestore (test-mode rules, expire 2027-01-02) and Storage bucket `arcticexpresshackathon.firebasestorage.app`.
- A web app registered in the console for the `NEXT_PUBLIC_FIREBASE_*` values.
- A service-account key (`FIREBASE_SERVICE_ACCOUNT_FILE`): ask Oljen. Never commit it; `.gitignore` covers `service-account*.json`.
- Bucket CORS allows `http://localhost:3000` and `http://127.0.0.1:3000` (add more with `CORS_ORIGINS` and rerun `npm run firebase:setup`).

## Decisions and trade-offs

- Firebase Storage (GCS signed URLs) instead of the S3-compatible plan, since the project already has a bucket. The worker contract is unchanged: it only sees signed URLs.
- Top-level collections with `ownerId` rather than nesting under users, because job callbacks only know the job ID. Lists sort in code to avoid composite indexes.
- Assets become ready lazily (checked on read) instead of a separate "upload finished" call, so the frontend didn't need to change.
- The account check is cached per process, which cut a project page from about 3 s to about 0.9 s.

## Open issues and next steps

- Firestore and Storage security rules are still open test mode. The app only uses the Admin SDK, so the rules can be locked to deny all client access.
- Test data from development is in Firestore/Storage under `users/demo-creator/` and can be deleted.
- Replace dashboard polling with an owner-scoped Firestore subscription.
- MCP callers need a Firebase ID token when `AUTH_MODE=firebase`; agent identity delegation is still open.
- The sign-in screen is functional, not designed. Christian can restyle `components/auth-gate.tsx`.

## Notes for the next agent

- Every store call is async now: `await` the functions in `lib/projects`, `lib/jobs`, `lib/storage` and `lib/creem/credits`.
- Firestore rejects `undefined` only if `ignoreUndefinedProperties` is off; the store turns it on once per process.
- Changing `.env.local` needs a dev-server restart. Shell variables override `.env.local`, which is handy for testing (for example `AUTH_MODE=demo npm run dev`).
- Videos uploaded through the Firebase console are invisible to the app until imported with `npm run firebase:import`.
