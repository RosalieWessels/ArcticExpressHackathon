# Graphic text never breaks mid-word, clips or overlaps

- **Date:** 2026-12-03
- **Author:** Rosalie
- **Written with:** Claude Code
- **Branch / PR:** `rosalie/graphic-text-fit`
- **Area:** Boat worker (`worker/graphics.ts`, `worker/skills/animate.md`)

## Summary

Boat motion graphics no longer render broken labels like "Pytho / n" and "TypeSc / ript", clipped letters, or one label printed on top of another. Text is sized to fit its box and only wraps between words. Anything that still does not fit is shrunk in the browser at render time. A text or logo layer that would overlap another one on screen at the same time is dropped.

## Why

A creator's Boat edit showed a custom layer graphic with "Python" and "TypeScript" broken mid-word, the tops and bottoms of letters cut off, and "AI and ML" printed over "Python". The cause was in the renderer:
- **Mid-word breaks:** text layers used `overflow-wrap:anywhere`, and the font was sized only from the layer's height. "TypeScript" came out about 435px wide in a 145px box, so it broke mid-word.
- **Clipping:** `overflow:hidden` with a 1.04 line height cut off the letters.
- **Overlaps:** nothing stopped two text layers sharing a spot.
- **Made worse recently:** the larger minimum text height from the bold-style change increased the font size.

## What changed

- `fitFont` (`worker/graphics.ts`): the largest font that fits a label on one line, or two lines split at spaces, using the layer's width and height and an estimated 0.7em per character for heavy type. Text layers use it instead of the height-only size.
- **Comparison card:** its font is scaled down when the chips' estimated width is wider than the graphic. Chip labels never wrap (`white-space:nowrap`).
- **CSS:** text layers no longer clip (`overflow` visible, line height 1.12, `overflow-wrap:normal`, no hyphenation).
- **In the browser:** `shrinkToFit` in the timeline script shrinks text layers and cards in 8% steps until they fit, as a check after the estimate.
- **Overlaps:** `withoutCollisions` drops a text or logo layer that overlaps a kept one by more than 15% of the smaller layer while both are visible. A layer that fades out (a pose to opacity 0) before the other appears does not count. Shapes may sit under anything.
- `worker/skills/animate.md`: tells Claude not to stack labels, and to give labels about 7% of the overlay width per character.

## How to run and test

`npm run typecheck` passes. A Node check used the screenshot's layout (an 805×261 overlay, 145px-wide text boxes):
- The widest words now fit: "Python" and "TypeScript" are both 133px.
- Under the old code the widest words measured 261px for "Python" and 435px for "TypeScript", which is the mid-word break in the screenshot.
- The overlapping "AI and ML" layer is dropped, and a fade-out-then-replace swap in the same spot is kept.

Not verified: a real Boat render. A headless-browser before and after screenshot was attempted, but this machine's headless Chromium stalls on animation-frame waits, so it did not complete.

## Setup outside the repo

None.

## Decisions and trade-offs

- **Shrink, never break:** a label in a narrow box can come out small (about 19px for "TypeScript" in the screenshot's box). The skill now asks Claude for wider label boxes.
- **Drop, not move:** a colliding layer is dropped rather than moved, because moving it could land it on the face or another element.

## Open issues and next steps

- Narrow text layers could be widened automatically when the space to their right is free.
- The 0.7em-per-character estimate is tuned for heavy Arial. The browser check covers other fonts.

## Notes for the next agent

If you change graphic fonts or letter spacing, revisit `charEm` in `worker/graphics.ts`.
