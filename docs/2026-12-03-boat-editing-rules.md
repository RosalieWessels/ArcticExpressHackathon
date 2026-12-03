# Editing rules for Boat edits

- **Date:** 2026-12-03
- **Author:** Rosalie
- **Written with:** Claude Code
- **Branch / PR:** `feature/boat-editing-rules`
- **Area:** `worker/`, `lib/editing/boat.ts` (worker file list only)

## Summary

The Claude-directed Boat previews now follow a shared set of reel-editing rules. The rules cover the face, the Instagram safe area, captions, emoji and claims. Claude gets them in its system prompt, and the worker enforces the layout ones in code. The VM tracks the speaker's face, and no caption, label or title card is placed over it. The title preview takes its topic from a transcript of the footage instead of a hardcoded one. Portal uploads no longer get the plain FFmpeg re-encode: every portal job renders the whole clip with face-aware captions in a ground-truth style. `worker/skills/reel-editing.md` is the full rule book for the future Agent SDK editor.

## Why

The previews let Claude choose caption placement and size freely. That allowed captions at the top of the frame over the face, 5% side margins under the Instagram button column, six-word lines, Whisper punctuation ("START,"), and emoji that HyperFrames draws as boxes. The title card in `claude-preview.ts` reached into the right-hand button column and the bottom UI. The rules come from hand-editing creator reels and from the feedback on those edits.

## What changed

- `worker/analysis.ts` (new), shared by both previews:
  - `prepareOpening()` makes an upright 5 s opening, at most 1080 wide.
  - `pythonEnvironment()` is one venv per job with `faster-whisper==1.2.1` and `opencv-python-headless==4.10.0.84`.
  - `transcribe()` is the Faster-Whisper `tiny.en` script, moved out of `reference-preview.ts`.
  - `detectFaces()` runs OpenCV YuNet at 4 samples a second. It downloads `face_detection_yunet_2023mar.onnx` from OpenCV Zoo and checks it against a pinned SHA-256.
- `worker/editing-rules.ts` (new):
  - `editingRules`, the prompt text;
  - `safeArea()`, the Reels margins x 100–930 and y ≥ 250 at 1080x1920, scaled to the frame, with a 5% margin for non-vertical video;
  - caption helpers: `captionWord()` strips trailing `,.;:` and emoji, `captionLines()` caps words and characters per line, `maxCaptionChars()`;
  - `stripEmoji()`;
  - face geometry: `faceDuring()` is the padded union of face boxes over a time window ±0.25 s; `firstClear()` picks the first candidate box that doesn't overlap it.
- `worker/reference-preview.ts`:
  - The system prompt includes the rules.
  - `layout` no longer offers `upper`.
  - `wordsPerLine` is capped at 3 and lines break by character width.
  - Caption font is 7.9% or 10.5% of the width (was 6.5% or 8.4%).
  - Captions and the opening label are positioned inside the safe area in pixels.
  - Emoji are stripped from captions and the label.
  - Face rule: each caption line is checked against the face during its own time window. It moves below the face, then above it, inside the safe area. The opening label is dropped if it would touch the face. Conflicts are logged as `Face rule: …`. If face tracking fails, the job fails rather than ship an unchecked edit.
- Portal jobs (`worker/boat-entry.ts` `job` mode) call `renderCaptionedEdit()` in `worker/reference-preview.ts`. It transcribes the whole clip (≤120 s), tracks the face, and renders `composition()` with `groundTruthStyle`: white bold, soft shadow, `#FFD300` active word, 3 words a line, at chest level. It reports `transcribing` then `rendering` progress. The `file` and `fetch-file` CLI modes still render the plain baseline.
- Caption lines also break at sentence ends (`.?!`), so a line never reads "apps Then".
- `startBoatEditingJob` no longer rejects jobs with reference videos. It drops their URLs before the VM, since styles from references are not wired in yet. This also lets revisions run.
- `worker/claude-preview.ts`:
  - The system prompt includes the rules.
  - The hardcoded "software engineering roadmap" topic is gone. Claude gets the Whisper transcript of the opening and is told to take the topic from it and the frames.
  - `placeCard()` tries Claude's side, then the other side, at the default chest height (66%), below the face, then above it, inside the safe area, and uses the first position clear of the face. If none is clear, the card is skipped and a log line says so.
  - The slide motion now enters from inside the card.
  - The card and text are positioned in pixels. Title copy has emoji stripped, and the title and subtitle are larger (4.2% and 2.8% of the width, so at least 28 px).
- `lib/editing/boat.ts`: `analysis.ts` and `editing-rules.ts` are added to `workerFiles`, so they are uploaded to the VM. `Face detection` errors pass through to the CLI output (also in `boat-entry.ts`).
- `worker/skills/reel-editing.md` (new): hard rules, pacing, captions, graphics, B-roll and a delivery checklist.

## How to run and test

- `npm run typecheck` passes.
- Ran `analysis.ts` locally on a 5 s talking-head clip. The venv install, transcription and face tracking took about 25 s, and a face was found in 20 of 20 samples. Then rendered both previews twice: on the clip, and on a copy shifted down 650 px so the face sits on the default caption line. On the shifted copy, the captions moved above the face (y ≈ 1150) and the title card moved to y 919. On the normal clip, the captions stayed at 1430 and the card went above the head, because at chest height it touched the chin. All renders stayed inside the safe area.
- Ran `renderCaptionedEdit()` locally on a 20 s talking-head clip: about 2 minutes including the venv install, 84 words, a face in 81 of 81 samples, a 1080x1920 output with audio, and captions inside the safe area and below the face.
- Rendered `composition()` locally with HyperFrames on a five-second talking-head clip (1080x1920), the transcript and a mock plan. Captions sat at y 1430 inside x 100–930 at 113 px, with at most 3 words a line, the active word highlighted, and "today," shown as "today". The emoji was stripped from the opening label.
- Not run on Boat: no `BOAT_API_KEY` or `ANTHROPIC_API_KEY` in this session. Rendered the FFmpeg title card locally in both placements: it stays inside the safe area below the face.

## Setup outside the repo

None.

## Decisions and trade-offs

- Rules are enforced in code where they are geometric. Prompts alone are not reliable with Haiku and a reference that breaks the rules.
- `upper` caption placement was removed instead of being clamped, because top captions on a talking head cover the face or the header.
- YuNet over MediaPipe: it is small (230 KB), runs in OpenCV with no extra runtime, and matches the tracker used for hand edits. The model is downloaded per job and checked against its hash rather than committed, because worker files are uploaded as text.
- The face box is padded (25% above for hair, 10% below, 12% at the sides) and unioned over each element's whole time on screen, so a lean mid-caption still counts.
- Captions that cannot avoid the face (it fills the frame) keep the default position and are logged, because captions are always on. Graphics are dropped instead.

## Open issues and next steps

- Feed a creator's learned style (`CreativeProfile.style`, or a `StylePlan` read from their reference videos) into `renderCaptionedEdit()` in place of `groundTruthStyle`. The layout rules apply to any style.
- Check Boat `small` disk and speed: the venv (about 700 MB) plus HyperFrames' 1 GB free-space check need room, and a 120 s clip must finish inside the 1800 s TTL.
- Not live-tested through the portal → Firebase → Boat callback flow.

- Add a safe-zone and face-overlap check on rendered frames, not only on planned boxes.
- Pre-install the Python packages and the face model in `BOAT_WORKER_SNAPSHOT` to save about a minute per job.
- Handle full-screen graphics when the speaker looks away (YuNet landmarks give a yaw estimate).
- Load `worker/skills/reel-editing.md` into the Agent SDK editor when `worker/agent` is built, and validate `EditPlan` overlays against `safeArea()`.

## Notes for the next agent

Keep `editing-rules.ts` and `skills/reel-editing.md` in sync. Face boxes are in pixels of the prepared opening (≤1080 wide), so render from that file, not the raw source, or the coordinates won't match. Every new worker file must be added to `workerFiles` in `lib/editing/boat.ts`, or the VM will not have it. Creator instructions override the defaults in the skill, but not the hard rules.
