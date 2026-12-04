# Sound effects on visible actions

- **Date:** 2026-12-04
- **Author:** Rosalie
- **Written with:** Claude Code
- **Branch / PR:** pushed straight to `main` at the user's request
- **Area:** Boat worker (`worker/sound-effects.ts`, `worker/sfx-library.json`, `worker/reference-preview.ts`, `worker/creative-edit.ts`, `worker/skills/creative-edit.md`), Boat file list (`lib/editing/boat.ts`)

## Summary

Edits now get short sound effects on visible actions: a pop when a photo pops up, a woosh when a graphic or B-roll cuts in, and in creative mode whatever Claude Code times to its own animations (ding, counter, impact, glitch, money, shutter, riser). The voice is normalized to −14 LUFS, and the effects are mixed under it with a limiter. A brief that asks for no sound effects turns them off.

## Why

The creator asked for sound effects like a pop for a new image. Her hand-made edits in `/root/project/Video_Editor` use them on every visible action.

## How Video_Editor does it

Each `projects/<name>/build.py` has a hand-timed `SFX = [(time, name, gain), …]` list, one sound per visible action, with gains of 0.25–0.5. The final ffmpeg pass:
- normalizes the voice (`loudnorm=I=-14:TP=-1.5:LRA=11`);
- delays each sound with `adelay` and scales it with `volume`;
- mixes everything with `amix=normalize=0:duration=first`, then `alimiter=limit=0.89`.

The sounds are 9 WAVs in `projects/bluehost/sfx`, cut from her pack video in `Raw_Footage/sound effects`: pop, woosh, ding, counter, impact, glitch, money, shutter, riser.

## What changed

- **`worker/sfx-library.json` (new):** those 9 sounds as 96 kbps Opus, base64 (108 KB). Boat's `writeText` only ships text files.
  - Rebuild: `ffmpeg -i <name>.wav -c:a libopus -b:a 96k -ar 48000 <name>.ogg` for each sound, then `{name: base64}`.
- **`worker/sound-effects.ts` (new):**
  - `soundEffects`: names and when to use each, for Claude Code's brief.
  - `cleanSoundCues`: drops unknown sounds and out-of-range times, clamps gains to 0.05–0.7, keeps cues 0.25 s apart, and caps them at about one per second.
  - `plannedSoundCues`: pop for each photo shown, woosh for each graphic, a softer woosh just before each B-roll cutaway.
  - `muxWithSounds`: the Video_Editor mix. Without cues or without audio it copies the audio as before.
  - `wantsNoSfx`: matches briefs like "no sound effects" or "without sfx".
- **`worker/reference-preview.ts`:**
  - `renderPage` takes sound cues and mixes them in place of the plain audio copy. It logs "Sound effects mixed: N (pop×3, woosh×2)".
  - `composition()` returns `soundCues` built from what it actually placed.
  - Creative edits read `sfx.json` from the workspace.
- **Creative mode:** `EDIT.md` gets a "Sound effects" section that lists the sounds and asks for `sfx.json` (`[{t, sound, gain}]`). The skill's workflow gets a step for it. With a no-sound brief, it says not to write one.
- **Normalization is new for every edit with sound effects:** the voice is now normalized to −14 LUFS, as in Video_Editor. Before, it was copied at its recorded level.

## How to run and test

- **Typecheck and build pass,** and every worker file is shipped.
- **Cue cleanup:** a ding 0.1 s after a pop, an unknown sound and a cue past the end are dropped. Planned cues come out as pop, woosh, and a softer early woosh. `wantsNoSfx` matches "no sound effects please" but not "add more sounds".
- **Mixing,** with a silent voice: a pop cued at 0.5 s is audible from 0.55 s, and a woosh cued at 2.2 s swells in from 2.38 s. Audio length matches the video, peaks are about −5.6 dBFS, and the limiter holds.
- **Creative mode:** the `EDIT.md` sound section renders in a stand-in creative run.

**Not tested:** a full render on Boat. HyperFrames can't render on this machine (under 1 GB free). Listen to the first real edit for levels.

## Setup outside the repo

None.

## Decisions and trade-offs

- **The sounds come from the creator's own pack.** Check that its license allows using them in videos made for other users of the app before opening it up. If it doesn't, replace `sfx-library.json` with licensed or generated sounds; the names and the code stay the same.
- **Planned edits get pops and wooshes only.** The planner doesn't describe what each graphic means. Claude Code can pick dings, counters and impacts because it knows its own animations.
- **Normalize to −14 LUFS** whenever effects are mixed, so their gains sit right relative to the voice, whatever the recording level.

## Open issues and next steps

- No sound for punch-ins or caption pops (Video_Editor doesn't use them either).
- No background music (Video_Editor's memory says the creator doesn't want it).
- The studio has no toggle; only the brief turns sound effects off.

## Notes for the next agent

- Keep `sfx-library.json` and `worker/sound-effects.ts` names in sync. Both are in `workerFiles`.
- `muxWithSounds` uses `-c:v copy` and re-encodes only the audio.
