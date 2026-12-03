# Home: content gaps and projects first, one aligned column

- **Date:** 2026-12-03
- **Author:** Sangeeths
- **Written with:** Claude Code
- **Branch / PR:** `feature/home-projects-first`
- **Area:** `components/home/home.tsx` only

## Summary

The Home page now leads with what matters in a video studio. The order is a compact welcome banner, then Content gaps, then Projects, then Ideas beside Add a style reference. Every section shares the same edges and a single 20px gap, and the Ideas and style-reference panels end on the same line.

## Why

Projects sat at the bottom of Home, below Ideas, the style reference and the Content gaps invite, so the main work was below the fold. The Ideas and style-reference cards also had different heights, which made the page look unaligned.

## What changed

- `components/home/home.tsx`:
  - The page is one `grid gap-5` column, so spacing comes from the grid instead of per-section margins (removed `mt-5`/`mt-6`).
  - The welcome banner padding went from `pt-16/24 pb-9/11` to `py-8/10` and the title is slightly smaller, so Projects shows without scrolling on a laptop screen.
  - New order: banner, `GapsInvite`, Projects, then the Ideas and style-reference row.
  - That row no longer uses `items-start`, so both panels stretch to the same height. "Open style library" uses `mt-auto` to sit at the bottom, level with the Ideas footer.

## How to run and test

- `npm run dev`, then open `/dashboard`.
- `npx tsc --noEmit` passes.
- Checked in Chrome at 1728px wide: all sections span the same 412–1564px edges, the gaps are 20px, and both row panels run 700–994px. New project, the project tile, the Ideas follow field and chips, and the style-reference form render and behave as before. Not checked on a real phone; below `lg` the row stacks as before.

## Setup outside the repo

None.

## Decisions and trade-offs

- Content gaps sits above Projects at the user's request: it sets direction (what to make next), then Projects holds the work.
- Kept the welcome banner (the Creation of Adam detail is part of the brand) but made it shorter rather than removing it.

## Open issues and next steps

- If Home gets more sections, keep them inside the same grid so spacing stays uniform.

## Notes for the next agent

- Don't add top margins to Home sections; the parent `grid gap-5` spaces them.
- `IdeasPanel` (in `components/ideas/ideas.tsx`) pins its Keenable footer with `mt-auto`, which is what lets the stretched row line up.
