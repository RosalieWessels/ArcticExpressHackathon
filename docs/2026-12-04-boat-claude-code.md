# Claude Code editing and a preloaded Boat runtime

- **Date** 2026-12-04
- **Author** Rosalie
- **Written with** Codex
- **Branch** `codex/boat-claude-code`
- **Area** Boat provisioning and worker (Rosalie)

## Summary

Set `BOAT_EDIT_PLANNER=claude-code` on the app server to plan Studio edits with headless Claude Code on the Boat VM. It gets the same timestamped reference and B-roll images, footage frames, transcript, brief, and prior edit as the API planner. The worker composes the draft, captures two frames in HyperFrames, and asks Claude Code for one revision before rendering the MP4. The first plan is usable if the review times out or fails. The review compares those frames with the reference and checks what the compositor actually managed to place.

## Why

The direct API planner has no opportunity to inspect the rendered result. A second pass can spot a missing overlay or a caption treatment that looks different in the composition. A preloaded VM also removes package installs and model downloads from the job startup path.

## What changed

- `worker/claude-code.ts` sends the shared multimodal prompt to Claude Code and reads its structured plan.
- `worker/reference-preview.ts` renders draft frames for one review on Studio jobs before composing the final video.
- `worker/prepare-runtime.sh` prepares a versioned runtime that the worker can reuse across jobs launched from a saved Boat snapshot.

## Run and verify

1. Set `EDITOR_MODE=boat`, `BOAT_EDIT_PLANNER=claude-code`, `BOAT_API_KEY`, and `ANTHROPIC_API_KEY` on the app server. Restart the app. Rosalie can share access to the Boat and Anthropic workspaces.
2. In Studio, add a clip and a style reference and click **Start edit**. Look for **Planning and reviewing the edit with Claude Code** and the styled preview. Check Boat logs for `Rendering draft frames for Claude Code review.` and the final counts for B-roll, motion graphics, and camera moves.
3. The `npm run edit:boat -- --claude --from-env SOURCE_URL /path/to/output.mp4 --reference-env REFERENCE_URL` smoke command uses the configured planner for the five-second reference preview. The draft review runs on full Studio jobs.

## Setup outside the repo

1. Create a clean Ubuntu Boat VM using the same organization and worker size as Studio. Copy `worker/prepare-runtime.sh` into it and run `bash prepare-runtime.sh` as the regular Boat sandbox user. The script installs FFmpeg, FFprobe, fonts, Claude Code, Faster-Whisper, OpenCV, the speech and face models, HyperFrames, GSAP, and the render browser. Keep job envelopes, footage, keys, and credentials off the base VM.
2. Save it with `boat snapshot <sandbox-id> atelier-editor-v1`, wait for the snapshot to be ready, and set `BOAT_WORKER_SNAPSHOT=atelier-editor-v1` on the app server. Stop the template VM when finished.
3. Studio and the Boat CLI both default to `large` with the `atelier-editor-v1-20261204072829` snapshot. Use `BOAT_WORKER_SIZE` and `BOAT_WORKER_SNAPSHOT` to override those settings. Deployments using a Boat account without access to that snapshot need their own preloaded snapshot. Provisioning checks the runtime before it starts the job.
4. Boat excludes most of `~/.cache` from snapshots, so the preloader saves the runtime under `~/.local/share/atelier-worker/v1` and records the executable path for HyperFrames.

## Decisions and trade-offs

- The setting defaults to `api`. Claude Code receives only media evidence and editing context, with shell and other built-in tools disabled and sessions kept off disk. The worker runs FFmpeg, HyperFrames, and GSAP and applies the same plan and face-placement rules in both modes.
- Each Claude Code pass has a time and spend limit. The draft review adds a model call and two frame captures. Preloading targets VM setup time and does not speed up the final encoding itself.

## Verification

- TypeScript and Next route type generation via `npm run typecheck`.
- Shell syntax via `bash -n worker/prepare-runtime.sh`.
- Local transport checks with a stub CLI verified image messages, restricted tool arguments, and structured plan output. A stub Messages API response verified that the default planner still sends reference frames and returns the existing plan format.
- A disposable Boat VM planned a four-second synthetic reference edit with Claude Code 2.1.328, reviewed two HyperFrames draft frames, and produced a decodable 270×480 MP4 with audio. The smoke did not cover Firebase callbacks or subjective quality on creator footage.
- A fresh VM booted from the saved snapshot, found Claude Code and the face model, loaded Faster-Whisper with networking disabled for model lookup, and rendered and decoded a 270×480 MP4 using the preinstalled browser and HyperFrames.
- With both Boat overrides unset, the CLI submitted the saved snapshot and the `large` size, Boat returned a `large` VM, and the worker rendered a synthetic clip.

## Open issues

This uses the existing caption, overlay, B-roll, and camera-move primitives. Primary-footage trims, freeform zoom curves, and persisted reference analysis are future work.

The larger VM provides more CPU and RAM for demanding footage. The captioned-edit limit is still 120 seconds.

## Notes for the next agent

When changing pinned runtimes or models, advance the runtime directory and rebuild the saved snapshot. Keep the shell setup and the worker's fallback versions in sync.
