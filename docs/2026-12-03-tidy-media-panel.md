# Tidier media panel in the studio

- **Date:** 2026-12-03
- **Author:** Rosalie
- **Written with:** Claude Code
- **Branch / PR:** `rosalie/tidy-media-panel`
- **Area:** Studio media panel (`components/studio/studio.tsx`, `components/studio/media-bin.tsx`)

## Summary

The media panel in the editing view is less cluttered:
- **No credit banner:** the amber box at the top saying an upload starts a 5-credit edit is gone. That note is now one line of small print under the empty Clips drop zone, together with the file formats.
- **Hints:** the one-line hint under each section (Clips, B-roll, Style references) shows only while that section is empty.
- **Library button:** the full-width "Add from content library" button is now a small "From library" button in the Clips header.
- **Reel link:** the "Or paste a reel link" field sits under Style references, the section it adds to, instead of at the bottom of the panel.

## Why

The creator found the panel cluttered, especially the credit banner at the top.

## What changed

- **`studio.tsx`:** removed the banner. Passes `uploadEditCredits` and the reel-link form (`referenceLink`) to `MediaBin`.
- **`media-bin.tsx`:**
  - `DropSection` takes `onBrowseLibrary` (header button), `note` (small print under the empty drop zone) and `footer`.
  - The count badge moved next to the section title.
  - Hints show only for empty sections.

## How to run and test

`npm run typecheck` passes. Not checked in a browser: the headless browser on the agent's machine stalls on animation-frame waits.

## Setup outside the repo

None.

## Decisions and trade-offs

The credit note only shows while no clip is uploaded. The credit balance stays in the header. Uploading more clips still starts edits, as before.

## Open issues and next steps

None known.

## Notes for the next agent

None.
