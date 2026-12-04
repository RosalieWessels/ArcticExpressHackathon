# One side panel for the studio, a single brief with an example, and a clean phone layout

- **Date:** 2026-12-04
- **Author:** Christian
- **Written with:** Claude Code
- **Branch / PR:** straight to `main`
- **Area:** studio (`components/studio/*`), homepage (`components/landing/*`), dashboard and projects (`components/home/*`), account nav, shared button CSS (`app/globals.css`). UI only, no API or worker changes.

## Summary

The studio's five tabs (Media, AI edit, Captions, Audio, Suggestions) are now sections in one scrolling side panel, each one collapsible. Style references come only from a pasted link. The separate Script field is gone: the video description takes everything, with an explainer box and a **See an example** dialog showing the friendship-paradox brief that made one of our best reels. The homepage and app pages were cleaned up for phones.

## Why

Chris found the studio confusing: five tabs, two ways to add a style reference, and a script field most people skipped (they put the script in the instructions anyway). On phones the homepage header was cut off, sections switched between centred and left-aligned, and several app cards were squashed.

## What changed

- **Studio panel**
  - New `components/studio/side-panel.tsx` (`SidePanel`, `PanelSection`). Sections stay mounted while collapsed (hidden, `inert`), so suggestions being measured and half-typed text survive. Headers are sticky and show a short status ("1 clip", "Revising version 2", "After your first edit").
  - Placement: docked right of the preview and timeline on `lg`; below that it follows the timeline down the page.
  - Removed `toolbar.tsx`, `tool-sheet.tsx` and their CSS.
  - `studio.tsx`: `tool` state became `openSections`, plus `reveal(id)`, which opens a section and scrolls to it. Timeline layers, suggestion markers and the timeline's + button reveal the matching section. AI edit is open by default; Media is also open until the project has a clip.
  - Revising: with a finished version selected, AI edit revises it (`revisingId`) unless **Cancel** chose a new edit (`freshEdit`). Selecting another version resets that.
- **Style reference is link-only.** `media-bin.tsx`: the reference section has no upload or drop zone, just the link form ("Paste a reel or TikTok link"); existing references are still listed with their analysis status.
- **One brief**
  - `direction-panel.tsx`: the Script disclosure is gone (`script` is no longer sent). An explainer box says to put in the script, what's on screen at each part, and the look. The field is taller, resizable, and capped at 4,000 characters, the API's `instructions` limit.
  - New `example-brief.tsx`: the **See an example** dialog with the uploads (one 40 s talking-head take, four images in `public/examples/friendship-paradox/`), the full instructions with **Copy**, and why the brief works.
- **Phones**
  - `app/globals.css`:
    - `html, body { overflow-x: clip }`, so decorative paintings can't widen the page (that pushed the fixed homepage header's "Open studio" off-screen).
    - `.studio-button`'s `display` moved into a layer, so `hidden` / `sm:inline-flex` work on buttons again; before, the unlayered rule overrode them.
  - Homepage: section headings and ledes are centred below 768 px (`landing.css`). "Another creator" shows its heading before the videos; the "Three stops" cards and feature text are centred. Pricing shows the three packs as compact side-by-side cards on phones. The footer is centred.
  - Dashboard: the Content gaps card stacks and centres. Projects: search gets a full-width row. Account: the three settings links fit one centred row (no icons) on phones.

## How to run and test

- `npm run typecheck` passes.
- Headless Chromium at 390 × 844 (mobile) and 1440 × 900 on the dev server (memory mode, demo project): homepage, dashboard, projects, ideas, library, content, gaps, brands, account, admin, onboarding and the studio. No horizontal page overflow, no console errors. Desktop looks as before.
- Studio: sections expand and collapse, the Media section shows the link-only style reference, the example dialog opens and scrolls on desktop and phone.
- **Not verified:** the panel with a finished version (Captions, Audio and Suggestions filled in), because the demo project has no finished edit. Real phone Safari, beyond Chromium's mobile emulation.

## Setup outside the repo

None.

## Decisions and trade-offs

- The panel stays on the right, where the tool sheet already docked.
- Collapsed sections stay mounted rather than unmounting, to keep the Suggestions state the old sheet preserved.
- The 4,000-character cap follows the API instead of raising the server limit; the old separate script allowed 10,000.
- My earlier phone styles for the admin table were dropped in the merge: `admin.css` on main already has the same layout.

## Open issues and next steps

- If people paste scripts longer than about 3 minutes, raise `instructions` in `lib/schemas.ts` (and the worker's prompt budget).
- The example brief mentions a Facebook-study screenshot and a simulation plot that aren't among its four images. Add them, and the finished reel, if Chris sends them.
- On phones the studio preview still takes about half the screen, and the Account credit packs are full-size cards.

## Notes for the next agent

- Add a studio tool as a new `PanelSection` in `studio.tsx` and an icon in `sectionIcons`. Use `reveal(id)` to open it from elsewhere.
- Unlayered CSS beats Tailwind utilities. Keep `display` (and anything a utility may need to override) out of unlayered component rules.
