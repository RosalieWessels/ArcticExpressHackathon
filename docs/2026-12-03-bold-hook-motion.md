# Bold, rounded graphics and motion through the whole edit

- **Date:** 2026-12-03
- **Author:** Rosalie
- **Written with:** Claude Code
- **Branch / PR:** `rosalie/bold-hook-motion`
- **Area:** Boat worker (`worker/graphics.ts`, `worker/reference-preview.ts`, `worker/caption-plan.ts`, `worker/editing-rules.ts`, skills), callback validation in `lib/schemas.ts` (Oljen)

## Summary

Claude-directed Boat edits now default to a bold, rounded look with no thin lines. Graphic layers have sensible minimum and maximum sizes. The footage gets quick punch-ins (1.07× zooms that ease back) on key words through the video, as well as the opening push. The planner is asked to stack motion in the first two seconds and keep something changing on screen every 3–5 seconds.

## Why

Creators wanted edits to look bolder and rounder ("no thin squiggly lines"), graphics sized appropriately, and more animation at the start and throughout to hook viewers and keep them watching. Before this, the only footage motion was the 1.65 s opening push. The comparison card used hairline dividers and a thin step connector, the opener had a thin underline, and Claude could draw shapes 1–3% tall (the animation skill even suggested a 3%-tall line).

## What changed

- `worker/graphics.ts`: graphic styles are heavy and rounded.
  - **Comparison card:** items are rounded chips with no divider lines, and the count badge is an accent pill. The card radius is bigger and the type is weight 900.
  - **Steps:** the step circles are bigger (1.9em) and the connector is a 0.7em rounded bar.
  - **Size limits in `cleanLayers`:** shapes are at least 12% of the overlay tall and 8% wide, text 30–45% tall, logos 22–55% tall. Layers are kept inside the overlay.
  - **Rounded corners:** every layer gets a radius of at least 35% of its shorter side, so a thin bar becomes a pill.
  - **Headroom:** `placeGraphics` reserves space using the new step size.
- `worker/reference-preview.ts`:
  - **Camera moves:** `cameraMoves` replaces `openingCamera`. It renders the opening push and punch-ins from one list, each zoomed around the face and skipped if it would crop the face. Face boxes are grown during moves, so captions and graphics keep clear.
  - **Punch-ins avoid graphics and photos:** they skip windows where a graphic or photo is planned, which are already a visual change. A zoom there would also cost the graphic its headroom.
  - **Planner output:** the planner returns `punches` (word indices), and `punchTimes` keeps them at least 2.2 s apart, after the opening and out of the last second. Edits planned without Claude get `autoPunches`: on sentence starts or after pauses, about every 3.5 s.
  - **Prompt:** a stacked hook, something changing every 3–5 s, and a default bold, rounded look. The opening label can now be a 2–4 word hook title.
  - **Bolder text:** the opener underline is a chunky bar, the opener and heavy captions use Arial Black where available, the caption pill is rounder, and the outline is thicker.
- `worker/caption-plan.ts`: `CaptionPlan.punches` (optional; plans saved before this render no punch-ins, so revisions of old cuts keep their look), `maxPunches` = 20.
- `lib/schemas.ts`: the job callback accepts `punches`.
- `worker/editing-rules.ts`, `worker/skills/animate.md`, `worker/skills/reel-editing.md`: the bold, rounded default and the hook and motion pacing, kept in sync.

## How to run and test

`npm run typecheck` passes. A local script built a full composition at 1080×1920 with an opening comparison card with steps, a custom layer graphic with a deliberately 2%-tall line, an opening title and four punch-ins. Headless Chromium then scrubbed the GSAP timeline. Results:
- The opening push reached 1.08× and eased back, and punch-ins held at 1.07×.
- One punch-in inside a graphic's window was skipped, and the footage was unzoomed during the graphic.
- Both graphics placed after tightening the card-to-steps gap. The first version of the bigger steps left the opening card 1px short of headroom and the renderer skipped it.
- The thin line rendered as a chunky pill. The opening title was correctly dropped because the test face reached the top safe area.

Not verified: a real HyperFrames render on Boat, a live Claude plan with punches, and whether Arial Black exists on the VM. If it doesn't, Arial at weight 900 is used.

## Setup outside the repo

None.

## Decisions and trade-offs

- **Renderer, not prompt:** the bold, rounded look is enforced in the renderer so a plan cannot reintroduce hairlines. References can still change colours, layout and motion, but not draw thin lines.
- **Small zoom:** punch-ins are 1.07× for 1.5 s, which is noticeable without being jarring, and never crop the tracked face.
- **Old plans:** saved plans without `punches` keep rendering without them, so a revision does not change a cut the creator approved.

## Open issues and next steps

- Comparison-card text is sized by the headroom above the head. In tight close-ups the renderer still skips a graphic rather than shrink text below about 26px at 1080 wide.
- Punch-ins could alternate their origin, for example slightly off-centre, to feel less repetitive.
- Rounded display fonts would need bundling on the VM. Today the renderer only has the system Arial family.

## Notes for the next agent

Keep `maxPunches`, the planner schema (`punches`), `punchTimes`, and `lib/schemas.ts` in sync. If you change graphic CSS heights (`.graphic-card`, `.graphic-steps`, the content gap), update `unitsTall` in `placeGraphics`, or graphics will overflow or be skipped.
