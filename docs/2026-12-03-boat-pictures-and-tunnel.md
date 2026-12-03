# Boat picture pop-ups and a local SSH tunnel for Boat jobs

- **Date:** 2026-12-03
- **Author:** Oljen
- **Written with:** Claude Code
- **Branch / PR:** `oljen/boat-pictures`
- **Area:** `worker` (Rosalie), `lib/editing` (Rosalie), `components/studio/direction-panel.tsx` (Christian)

## Summary

Boat edits can now show photos of the things the speaker names ("show pictures of the animals he talks about"): Claude picks up to four moments, the worker finds a real photo for each on Wikipedia or Wikimedia Commons, and the photo pops in on the spoken word without covering the face. Separately, a dev machine can run Boat edits without a public HTTPS URL: the app opens Boat's reverse SSH tunnel for each job, so the worker's progress callbacks (and memory-mode media) reach `localhost`.

## Why

The demo needs edits that do more than captions, and creators asked for visuals of what they talk about. Rosalie's `worker/skills/reel-editing.md` already describes photos and B-roll, but the editor only planned captions and an opening label. Testing Boat from a laptop also needed a public callback URL (a Cloudflare tunnel); Boat's own SSH access makes that unnecessary.

## What changed

- `worker/pictures.ts` (new): `cleanCues` (Claude's picks, at most 4), `fetchPictures` (times each cue to its spoken word, finds a photo, downloads it into the render workspace), `pictureClips` / `pictureStyles` / `pictureTimeline` (HTML and GSAP for the composition). Placement: a rounded card in the free space above the face if it is at least 20% of the frame tall, otherwise the whole frame for 1.8 s while voice and captions continue (hard rule 1). Photos: lead image of the best English Wikipedia article (JPEG only), then a Commons file search (JPEG only), never the same file twice.
- `worker/reference-preview.ts`: `StylePlan.pictures` in Claude's JSON schema and prompt (only when the brief asks for pictures, photos, images, B-roll or visuals); the transcript sent to Claude grows from 60 to 250 words so it can choose moments; `composition()` takes the pictures; `renderCaptionedEdit` fetches them after planning. `groundTruthStyle.pictures` is empty, so edits without a brief are unchanged.
- `lib/editing/boat.ts`: ships `pictures.ts` to the sandbox; when `APP_BASE_URL` is on localhost, URLs on the app's origin (callback, preview uploads, memory-mode media) go through the tunnel instead of failing `requireRemoteUrl`; the tunnel closes with the sandbox.
- `lib/editing/boat-tunnel.ts` (new): one-off ed25519 key, `api.sshKey` on the sandbox, pinned host key, `ssh -N -R <47000-47999>:127.0.0.1:<app port>`, and a check from inside the sandbox that the app answers before the job starts. `BOAT_TUNNEL=off` disables it.
- `components/studio/direction-panel.tsx`: a "Show pictures of what I mention" chip for edits and revisions.

## How to run and test

- `npm run typecheck` passes.
- Tunnel, by a stand-in app on `localhost:3100` with real Boat jobs: the sandbox reached the laptop, downloaded the clip, posted every progress callback, uploaded the MP4 and completed; the sandbox and ssh process stopped afterwards.
- Through the real app (Firebase data, `EDITOR_MODE=boat`, `APP_BASE_URL=http://localhost:3000`): an upload started an automatic Boat edit that completed in about 90 s, and a Studio "Start edit" with a caption brief produced version 2 with the requested styling.
- Pictures on Boat with "Show pictures of the animals he talks about": a 320x240 talking clip got two full-frame elephant cutaways on "elephants" and a later word; a 540x960 version got an elephant card above the head. Photo search checked locally: "elephant trunk" on Commons alone returned a nebula, which is why Wikipedia's lead image comes first.
- Not tested: the picture chip clicked in the Studio (the brief text is what matters), clips longer than 20 s, several pictures in a vertical clip, and the tunnel on Windows.

## Setup outside the repo

- `BOAT_API_KEY` (Rosalie) and `ANTHROPIC_API_KEY` in `.env.local`. The worker sends picture searches to `en.wikipedia.org` and `commons.wikimedia.org` from the sandbox; no key needed.
- The tunnel needs the `ssh` and `ssh-keygen` commands on the machine running the app (built into macOS and Linux).

## Decisions and trade-offs

- Claude names the spoken word and a search query, and the worker finds the time itself, because the transcript times are exact and model-written timestamps are not.
- Wikipedia's lead image first: searching Commons by file name is too literal. Photos are free-licensed, and some licences ask for attribution; the worker logs each file name, but the video shows no credit yet.
- Pictures only when the brief asks, so caption-only edits look exactly as before.
- Reverse SSH instead of a public tunnel: nothing to install, no public URL, and the forward lives only as long as the job's sandbox. A random high port inside the sandbox avoids HyperFrames' local servers.

## Open issues and next steps

- Show photo credits (for example a small caption at the end) before publishing real videos.
- Silent clips still fail at transcription ("The Boat editor could not finish this edit"), which is the most likely failure in a demo.
- Whisper mishears words ("trunks" became "pumps"); Claude still chooses a sensible query, but the timing follows the misheard word.
- "Start edit" waits about 10 s while the sandbox and tunnel start. The Studio could show "Starting…".
- If the Next.js process exits mid-job, the ssh process can outlive it until the sandbox stops (Boat's TTL).

## Notes for the next agent

- `worker/editing-rules.ts`, `worker/skills/reel-editing.md` and `worker/pictures.ts` share the face and safe-area rules: change placement in `pictureClips`, not in the prompt.
- New worker files must be added to `workerFiles` in `lib/editing/boat.ts`, or they never reach the sandbox.
- Pictures use track index 3 and z-index 1: above the footage, below captions (2) and the opening label (3).
