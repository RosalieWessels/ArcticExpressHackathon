# Import and analyze style references on Boat

- **Date** 2026-12-04
- **Written with** Codex
- **Area** Library UI (Christian), Firebase and reference routes (Oljen), Boat worker (Rosalie)

## Summary

Vercel records the reference task in Firestore and dispatches it to Boat. Boat downloads supported public links to private Storage and analyzes both project and Style Library references as soon as they arrive. File uploads enter the same analysis path after upload confirmation. The Style Library switch adds saved library measurements and a few contact sheets to the edit planner.

## Why

The previous live route started a local downloader without registering background work. The Vercel build did not include yt-dlp or FFmpeg. Even a successful import was treated as raw media, so every edit sampled the same files again.

## What changed

- A Firestore transaction claims each attempt and prevents concurrent dispatch for the same reference. The callback is scoped to the asset and attempt. Project and library polling can recover expired attempts and backfill older ready references one at a time.
- The worker uses FFmpeg to measure scene changes and creates a timestamped, three-by-three contact sheet. Claude describes captions, framing, overlays, and visible motion from the stills. Detected cut boundaries and the descriptions live on the user's Firebase reference record. The contact sheet lives in the user's private Storage folder.
- The planner receives saved evidence from the current project. When the Style Library switch is enabled, the planner also receives notes across the analyzed library and up to three library contact sheets within the reference budget. Unanalyzed videos can still be sampled directly. A reference attached to a project stays in that project.

## Setup outside the repo

Set Firebase Admin, `BOAT_API_KEY`, and `ANTHROPIC_API_KEY` in the deployment. `APP_BASE_URL` should point to the public app when the deployment's default URL is protected or a custom public hostname is required. The existing Boat snapshot works. On an older snapshot the link worker installs yt-dlp only when needed. New snapshot builds preload it. Memory mode continues to use the local downloader.

## Verification

- Local checks covered attempt-scoped callback authentication, replay safety, user isolation, cached notes and sheets reaching the planner, and fallback to raw references while analysis is pending.
- A disposable Boat VM measured a synthetic cut, created a JPEG contact sheet, obtained real Claude style descriptions, and delivered the authenticated worker result.
- A temporary Firebase reference verified the Firestore write, user isolation, and generation of a signed Storage URL for the sheet. The test removed its record afterward.
- A separate Firebase project-reference fixture stayed outside the shared Style Library. An isolated Studio API check queued edits with the library switch on and off and verified that project notes reached the worker in both cases.
- A live public YouTube test confirmed that the downloader ran on Boat and that an anonymous-download refusal returned a friendly import error. A successful social-media download and the deployed Vercel flow were outside the verification.

## Decisions and known limits

This is a per-reference cache. The planner reads patterns across all saved notes at job time, which means deleting a library reference also removes its evidence from future edits. Scene detection estimates shot boundaries and the frame samples can miss quick animation. Platforms can still refuse anonymous downloads, and the library surfaces a retry or file-upload option when they do.
