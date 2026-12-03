# Roast behind an icon in the studio

- **Date:** 2026-12-03
- **Author:** Rosalie
- **Written with:** Claude Code
- **Branch / PR:** `rosalie/roast-icon`
- **Area:** studio UI (`components/studio`, Christian's area); roast feature by Sangeeths

## Summary

The roast panel no longer sits under every finished version in the Preview column. A flame icon button next to **Download** and **Revise** opens it in a drawer that slides in from the right. Everything the roast did before still works: heat levels, Roast it, Play roast with the video seeking to each moment, and Fix it.

## Why

The always-open roast panel took up a lot of the editing view. Roasting is occasional, so it now takes one icon until it is used.

## What changed

- `components/studio/roast-drawer.tsx` (new): a fixed right-hand drawer, portalled to `<body>`, with a close button and Escape to close. It does not dim or block the page, so the video stays playable while Play roast seeks through it. It stays mounted when closed (`inert`, `aria-hidden`, off screen), so a roast that is being written is not cancelled by closing the drawer.
- `components/studio/monitor.tsx`: the `roast` prop is no longer rendered inline. The flame button (`aria-expanded`, `aria-controls="roast-drawer"`, highlighted while open) toggles the drawer.
- `components/studio/roast-panel.tsx`: layout only. The top border and margin are gone, the heat picker sits under the title, and there is room for the close button.

## How to run and test

`npm run typecheck` passes. In demo mode against `next dev`, a headless browser loaded a project with a finished version and found no inline roast. Clicking the flame icon opened the drawer, Roast it returned a demo roast inside it, and Escape closed it. There were no console errors. Not checked: Play roast speech (no audio in headless Chromium) and video seeking with a playable video (the headless browser cannot decode the sample).

## Setup outside the repo

None.

## Decisions and trade-offs

- **Drawer, not a modal:** the roast reads lines aloud while seeking the video, so the video must stay visible and usable.
- **Stays mounted:** closing must not abort a paid roast in progress.
- **Icon placement:** the icon sits with the other per-version actions, so it only appears for a finished version.

## Open issues and next steps

- The icon does not show whether a version already has a roast. A small dot on the icon would help.
- On narrow screens the drawer covers the whole width; close it to see the video.

## Notes for the next agent

`Studio` still builds `RoastPanel` and passes it to `Monitor` as `roast`; `Monitor` decides where it is shown. Tell Christian (studio UI) and Sangeeths (roast) about the move.
