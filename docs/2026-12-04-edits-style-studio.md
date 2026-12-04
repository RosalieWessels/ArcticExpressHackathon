# Studio laid out like Instagram Edits, in the Atelier theme

- **Date:** 2026-12-04
- **Author:** Sangeeths
- **Written with:** Claude Code
- **Branch / PR:** `feature/edits-style-studio`
- **Area:** `components/studio/*`, `app/styles/studio.css` (Christian's area: see the note under Open issues)

## Summary

The project page is now a video editor laid out like Instagram's Edits app. From top to bottom it has a top bar, a 9:16 preview, a play row, a timeline and a tool bar, and each tool opens a panel. It uses our light Atelier theme. Only the preview frame is the dark umber stage, so footage stays the brightest thing on screen. Everything the studio did before still works: uploads, B-roll, library, references, prompt, research, versions, live progress, roast and download.

## Why

The creator asked for the editor to look and work like Instagram Edits, with a timeline, sound and tracks, so creators recognize it at once. A first pass copied Edits' own dark palette. The creator then chose to keep the Edits layout and use our own theme for the colours.

## What changed

- **`studio.tsx`:** state and data are unchanged. The layout is now the top bar, the preview with the play row, the timeline, the tool bar, and a tool sheet. The sheet is docked on the right on large screens and is a bottom sheet below `lg`. Every panel stays mounted and inactive ones are only hidden, so the script, research and an in-progress roast survive switching tools. The tool that opens by default is Media when there is no footage, AI edit when there are no versions, and none after that.
- **`top-bar.tsx`:** X back to Projects. The project title, in Marcellus, opens a menu of versions. Style and credits chips, and Export (downloads the selected finished version).
- **`monitor.tsx`:** only the 9:16 preview frame now. It shows the empty state, live progress with the live preview frame, the failed state, and the finished video. The video has no native controls; clicking it plays or pauses.
- **`player.tsx`:** the player state hook. It tracks the current time every frame while playing, keeps mute and volume across versions, seeks, and goes full screen. Also the play row: timecode, play/pause, full screen, mute.
- **`timeline.tsx` and `timeline-media.ts`:**
  - A fixed playhead at the centre with the tracks sliding under it, and a time ruler.
  - Scrub by drag, wheel or keyboard (the playhead is a `role="slider"`).
  - Zoom with ctrl/⌘+wheel, a pinch, or the −/+ buttons.
  - The video track is a filmstrip taken from the version in the browser. Before a version exists, the uploaded clips show instead.
  - A B-roll row, plus layer tracks for captions, B-roll, original audio, music and text. The audio track draws a waveform when the browser can decode it.
  - Markers for timestamped roast lines.
  - The track header column (mute clip audio, cover, eye/speaker cells), and "+" to add media.
  - The exported prop types are the contract `studio.tsx` uses.
- **`toolbar.tsx`, `tool-sheet.tsx`, `tools.tsx`, `versions.tsx`:** the tools, all wired to existing behaviour:
  - **Media:** the media bin, the library picker and reference links.
  - **AI edit:** the direction panel, plus the clip-to-edit selector.
  - **Captions:** the version's caption plan, with chips that add the text to the prompt and start a revision.
  - **Audio:** volume and mute for the preview only, music in the edit plan, and the roast voiceover script.
  - **Roast:** the roast panel.
  - **Revise.**
  - **Versions:** the version list.
- **`roast-drawer.tsx`:** deleted. The roast lives in the tool sheet.
- **`app/styles/studio.css`:** the studio tokens (`--studio-*` for surfaces, text, selection and stage; `--track-*` for timeline track colours), the light `.studio-field`, and the sheet and toolbar helpers. `.studio-dark` is now only a class hook for the root and portalled menus; it no longer darkens anything.
- **`direction-panel.tsx`, `media-bin.tsx`, `roast-panel.tsx`:** the same as on main, except the roast panel no longer reserves space for the drawer's close button.

## How to run and test

- `npm run dev` and open `/projects/arctic-field-notes`.
- Checked in Chrome against the mock editor (memory data, demo auth):
  - Started an edit and the version finished.
  - The filmstrip and cover were built from the rendered video.
  - Playback moved the timeline under the fixed playhead while the timecode advanced.
  - Tapping the audio track selected it in blue and opened the Audio tool.
  - The Captions tool and Export worked.
  - The editor fits a 907px-tall desktop window with no page scroll.
- `npm run typecheck` passes.
- Not verified:
  - Phone width (the browser window could not be resized). The bottom-sheet drag, and touch pinch on the timeline.
  - A real waveform (the mock sample has no decodable audio).
  - A captions track (mock results carry no caption plan).
  - A signed Firebase URL that refuses CORS. The filmstrip and waveform then fall back to plain bars by design.

## Setup outside the repo

None.

## Decisions and trade-offs

- **Edits layout, Atelier colours.** The first pass used Edits' palette sampled from its App Store screenshots: `#0C1014` background, `#25292E` surfaces, `#FFDD00` selection, `#D300C5` audio, `#7638FA` text. The creator preferred our theme. The studio now uses limestone and white with ink text, cobalt for selection, gold only for live states and credits, fresco pigments for tracks, and the umber stage for the preview.
- **No fake tools.** Edits has split, speed, undo and trim. The API has no timeline editing, so those are left out instead of shown disabled. The yellow-turned-blue selection brackets are visual only.
- **Media is extracted in the browser.** The filmstrip seeks an offscreen `<video crossOrigin="anonymous">` and the waveform decodes a second fetch of the file. Both need the media URL to allow CORS, and both are cached per URL (at most 8).
- **Panels stay mounted.** That keeps a running roast and the direction panel's local state alive when switching tools, at the cost of rendering hidden panels.
- **Layer timing.** Captions, B-roll and audio layers span the whole video, because the worker reports word indices, not seconds. Only `plan.overlays` text layers have real start and end times.

## Open issues and next steps

- **Christian:** this rebuilds the studio in your area. The three panels keep your styling, but the page layout, the dark monitor and the drawer are replaced.
- The sidebar credits card does not refresh when an edit spends credits. That behaviour existed before.
- Timed caption and B-roll layers would need the worker to report word timings in seconds (Rosalie).
- Trim, split and reorder on the timeline need render-mode `EditPlan` editing. The timeline already has the selection and bracket visuals for it.

## Notes for the next agent

- Keep the exported types in `timeline.tsx` stable; `studio.tsx` builds against them.
- Colours come from the `--studio-*` and `--track-*` tokens in `studio.css`. Change the theme there, not in the components.
- Everything inside the preview frame is light-on-dark on purpose, because it sits on the umber stage.
- `.studio-button` CSS is unlayered, so Tailwind utilities cannot resize it. Export keeps the global button size.
