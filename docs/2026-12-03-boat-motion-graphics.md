# Reference-driven motion graphics above the speaker

- **Date:** 2026-12-03
- **Author:** Rosalie
- **Written with:** Codex
- **Branch / PR:** `codex/boat-motion-graphics`, followed by `codex/boat-animated-openers`
- **Area:** Boat worker (Rosalie), job callback validation (Oljen)

## Summary

Claude can design graphics for a talking-head edit using the creator's brief, transcript and sampled reference frames. Boat renders those graphics above the speaker. The screenshot's rounded comparison card, monochrome logos, accent counter and connected numbered markers are available as a layout. Claude can also arrange its own shapes, text and logos and keyframe their motion.

New captioned Boat edits also animate the first 1.65 seconds by default. A quick push-in or slower glide leads into the first caption, title or graphic, then returns to the source framing. The planner picks the pace from the creator's direction and the reference opening. Edits without references or a brief get the quick push-in without an additional Claude call.

## Why

The picture worker takes search terms from Claude and looks up JPEGs, first from English Wikipedia article thumbnails and then from Wikimedia Commons. The captions and pictures already have renderer-driven motion. Creators wanted designed animation in the style of their reference videos, with content and timing that fit the new clip.

## What changed

- `worker/skills/animate.md` is shipped to each VM and included in the Claude Messages system prompt. The planner reads chronological reference stills for visual treatment and an indexed transcript for copy and timing. This runs for Studio edits, revisions and the standalone Boat reference preview.
- `worker/graphics.ts` renders cards and progress markers, or custom layers with speech-timed position, scale and opacity. HyperFrames and GSAP render the validated data. Brand marks come from the bundled Simple Icons collection. Unsupported brands can use a text label.
- The renderer frames artwork inside the platform safe area using the padded face track. It checks caption placement and skips graphics when there is insufficient headroom. A placed graphic takes priority over a simultaneous photo or overlapping opener.
- The job callback retains the optional graphics plan for revisions. Older plans remain valid. This adds schema validation in Oljen's callback area.
- The caption plan now stores optional `openingMotion` for revisions. Claude can choose `punch`, `glide` or `none`. Legacy plans have no footage push. Explicit static or captions-only direction can opt out of opening effects. Opening preset graphics stagger their items and retain speech-timed step changes. An opening label, when present and clear of other overlays, reveals the text and then draws its underline. The renderer accounts for the camera move in face clearance and skips the push if it would crop the tracked face.

## How to run and test

- Run `npm run typecheck` and `npm run build`.
- Start a Boat edit in Studio with a talking-head clip and a style reference. A direction that exercises the layer renderer is “Animate a custom graphic above my head using the reference's colors and motion. Use my transcript to time the logo reveals and progress changes.”
- A local planner fixture checked skill loading, reference frame delivery, callback round-tripping, legacy plans, and placement with clear, tight and missing headroom.
- A live Claude request with a synthetic transcript and cropped reference artwork produced brand layers and a moving step highlight. One response also carried over an unsupported count badge, so the animation skill now explicitly checks reference copy against the new source.
- HyperFrames exported a five-second render at 30 fps. Frame inspection verified the Apple and Notion comparison card, the orange highlight advancing to step two, and a separate custom graphic with keyframed motion.
- For the opening change, `npm run typecheck` passed. Local fixtures covered plan and callback compatibility, short and silent footage, the static option, face framing and overlay priority. Five-second HyperFrames exports covered the push-in, staggered card entrance, title reveal and later speech-timed step highlight.

## Setup outside the repo

The existing Boat and Anthropic keys are required for Claude-directed Boat edits. No new setup is required. The logo paths are bundled from [Simple Icons 16.0.0](https://github.com/simple-icons/simple-icons/tree/16.0.0/icons).

## Decisions and trade-offs

Claude authors a declarative animation plan. The VM translates it into a reproducible timeline using supported text, logo, and shape layers. Motion inferred from reference frame samples is approximate. The renderer omits graphics that cannot fit above a tracked face.

## Open issues and next steps

The bundled logo collection covers a limited list of brands. A brand outside the catalog uses a label. A full Boat VM dispatch, render, upload and callback is outside the local verification.

## Notes for the next agent

Keep the graphic plan schema in `worker/caption-plan.ts`, the Claude output schema, the worker cleaner and `lib/schemas.ts` in sync. New VM assets must be listed in `workerFiles` in `lib/editing/boat.ts`. The animation skill runs as prompt instructions for the Messages API.
