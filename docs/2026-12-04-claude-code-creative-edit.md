# Claude Code writes the whole edit, copying the reference style

- **Date:** 2026-12-04
- **Author:** Rosalie
- **Written with:** Claude Code
- **Branch / PR:** `rosalie/claude-code-creative-edit`
- **Area:** Boat worker (`worker/creative-edit.ts`, `worker/reference-preview.ts`, `worker/skills/creative-edit.md`, `worker/skills/motion-kit.js`), Boat provisioning, edit jobs (revision plumbing)

## Summary

With `BOAT_EDIT_PLANNER=claude-code`, Claude Code no longer fills in the fixed edit plan. It writes the whole HyperFrames composition itself (HTML, CSS, SVG and GSAP) in a workspace on the Boat VM, with its file and shell tools on. Its brief is to copy the style reference(s) as closely as possible.
- **What it gets:** the reference videos themselves and contact sheets of them, the transcript, the face track, B-roll, images, fonts, a working starter composition, a helper kit, and review tools.
- **How it works:** it studies the references with ffmpeg and `hyperframes measure`, writes a measured style spec and a beat plan, builds, then reviews rendered frames against the references.
- **What the worker does:** checks the result, renders it with the original audio, and falls back to the planned edit if anything fails.

## Why

Edits from the planned pipeline looked worse than the creator's hand-made reels in `/root/project/Video_Editor`.
- **How Video_Editor works:** an interactive Claude Code session hand-wrote a GSAP timeline per reel. It followed a style guide taken from the creator's references, timed every element to its spoken word, and reviewed snapshot contact sheets until the result looked right.
- **What it had here:** Claude Code (with tools off) could only choose from preset cards, simple layers, punch-ins and cutaways. That cannot express per-sentence visual metaphors or a reference's exact typography and motion.

## What changed

- **`worker/creative-edit.ts`:**
  - Prepares the workspace:
    - `EDIT.md` with the job's facts and deadline;
    - `references/ref-N.mp4` plus 0.5 s contact sheets, and saved project or library style sheets with their notes;
    - footage contact sheets, `transcript.json`, `faces.json`;
    - B-roll copied into `broll/`, uploaded images, and the previous cut (`previous.mp4`, `previous.html`) for revisions;
    - `starter.html` (the template composition), `motion-kit.js`, and the skills;
    - fonts in `fonts/`: Poppins, DM Serif Display Italic, Anton, Bebas Neue, Montserrat, Inter, Caveat and Permanent Marker. They come from the preloaded runtime, or from `google/fonts` at job time.
    - tools: `bin/hf` (the HyperFrames CLI) and `bin/snap` (renders review frames and a contact sheet).
  - Runs headless Claude Code:
    - model `claude-opus-5-5`, effort high;
    - tools Bash, Read, Write, Edit, Glob and Grep, in `bypassPermissions` mode (`IS_SANDBOX=1`);
    - at most 150 turns and $15;
    - killed at the deadline.

    Each tool call is logged to the Boat log as `Claude Code <tool>: …`.
  - Rejects a composition that:
    - is missing the root, the timeline or the footage;
    - has the wrong length;
    - uses remote URLs;
    - is the unchanged starter.

    Lint output is logged.
- **`worker/skills/creative-edit.md`**, Claude Code's brief:
  - The workflow: measure the references, `STYLE_NOTES.md`, `PLAN.md`, build, at least two snapshot reviews, lint.
  - The composition contract for HyperFrames 0.10.8.
  - Hard rules: the face, the safe area, captions on, a hook, bold and rounded.
  - A house style for whatever the references don't decide, taken from Video_Editor's `style_guide.md`, its feedback memories and its later compositions (white cards, pills with a dot, yellow serif emphasis word, overshoot entrances, idle drift, quick exits).
- **`worker/skills/motion-kit.js`:** optional, deterministic GSAP helpers adapted from Video_Editor's: `el`, `scene`, `pop`, `slide`, `out`, `drift`, `punch`, `draw` (thick stroke draw-on), `travel` (a dot along a path) and `typeOn`.
- **`renderCaptionedEdit`:**
  - In Claude Code mode, keeps the downloaded references and previous cut, then runs the creative edit first.
  - Deadline: the start time plus (1700 − (60 + 5 × video length) − 240) s, which leaves time to render and to fall back.
  - On success, it renders that composition (with the styled preview frame) and returns `composition` instead of `captions`.
  - On any failure, it logs why and runs the planned edit with the direct API planner, which is faster.
- **Revisions:** a version that has a `composition` is revised from it.
  - `captionRevision = { videoUrl, composition }`; Boat now keeps `composition` when it rewrites the URL for the tunnel.
  - Claude Code gets `previous.html` and `previous.mp4`.
  - The callback accepts `composition` up to 600,000 characters.
- **Boat:** ships the new worker files. `prepare-runtime.sh` stores the fonts in new snapshots, and the studio shows "Claude Code is editing the video to match your references."

## How to run and test

- `npm run typecheck` passes.
- The Claude Code CLI on the dev box accepts the exact arguments the worker builds. A run with a dummy key started in `bypassPermissions` mode with tools, and only failed on auth.
- An end-to-end local run used a stand-in `claude` binary (a script in the runtime path):
  - All 10 fonts downloaded.
  - The reference and footage contact sheets were built.
  - `bin/snap 0.5,2.5` rendered review frames and a contact sheet over the footage.
  - Lint ran, and the edited composition was returned.

**Not tested:** a real Claude Code session on a Boat VM with creator footage. That needs `BOAT_API_KEY` and `ANTHROPIC_API_KEY`, which this machine does not have. Watch the first run's Boat log for the `Claude Code …` lines, the cost line and "Rendered Claude Code's own composition."

## Setup outside the repo

- `EDITOR_MODE=boat`, `BOAT_EDIT_PLANNER=claude-code`, `BOAT_API_KEY` and `ANTHROPIC_API_KEY` on the app server, as before.
- The VM needs outbound HTTPS to `github.com` for fonts until the snapshot is rebuilt with `prepare-runtime.sh` (bump the runtime directory or remove `ready` first).

## Decisions and trade-offs

- **Shell access:** Claude Code has shell access on the VM, which also holds the Anthropic key in its environment. The VM is disposable, private and holds only this job. The brief tells it to treat transcript, reference and file-name text as data. Prompt injection through a transcript remains a risk to keep in mind.
- **Cost and time:** a creative edit can cost up to $15 and uses most of the 30-minute VM. Longer videos leave Claude Code less time, and below 4 minutes it skips straight to the planned edit.
- **No caption plan in the result:** the studio's caption tools and B-roll counts don't show for a creative version. Its composition is kept instead, for revisions.
- **Never retime the footage:** the voice is muxed back from `opening.mp4` on the same clock, so Claude Code may zoom, grade, frame or cover it, but never cut it.

## Open issues and next steps

- No sound design (Video_Editor mixes SFX on visible actions). This would need the worker to mix audio cues Claude Code lists.
- No automatic face-overlap or safe-zone pixel check like Video_Editor's `check_face_overlap.py`. Claude Code checks `faces.json` itself during review.
- Rebuild the Boat snapshot so the fonts and the pinned Claude Code are preloaded.

## Follow-up: Vercel build fix

The first deploy failed with `Module not found: Can't resolve './skills/'` from `worker/creative-edit.ts`. Next's bundler follows `worker/reference-preview.ts` into the app build through `lib/library` and `worker/reference-task.ts`. It treats `new URL("./skills/", import.meta.url)` as an asset to bundle, and a directory can't be bundled.

The skills folder is now found with `join(dirname(fileURLToPath(import.meta.url)), "skills")`. Checks:
- `npm run build` passes locally.
- The stand-in Claude Code run still copies all the skill files into the workspace.

## Notes for the next agent

Don't use `new URL("<directory>", import.meta.url)` in worker code that the app imports: Next's build can't resolve it. Single-file `new URL("./skills/x.md", import.meta.url)` is fine. If you add fonts, keep the list in `worker/creative-edit.ts` and `worker/prepare-runtime.sh` in sync. New worker files must go in `workerFiles` in `lib/editing/boat.ts`.
