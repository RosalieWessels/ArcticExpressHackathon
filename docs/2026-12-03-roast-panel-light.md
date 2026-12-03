# Roast panel: readable in the light studio

- **Date:** 2026-12-03
- **Author:** Sangeeths
- **Written with:** Claude Code
- **Branch / PR:** `fix/roast-panel-light`
- **Area:** `components/studio/roast-panel.tsx` (studio, roast mode)

## Summary

The roast panel under a finished version is readable again. It was built for the old dark studio and kept its white text after Christian's light redesign. That made the roast lines, evidence, fixes, heat options and the credit labels nearly invisible on plaster. It now uses the light palette, matching `monitor.tsx`.

## Why

Found while testing roast mode in the browser after [roast mode](2026-12-03-roast-mode.md) was merged on top of the [Renaissance redesign](2026-12-03-renaissance-redesign.md). The roast worked, but most of its text couldn't be read.

## What changed

`components/studio/roast-panel.tsx`, colours only, following the redesign's conventions:

- **Text:**
  - `text-white` became `text-foreground`.
  - `text-white/40`–`/60` became `text-muted-foreground`.
  - `text-white/65`–`/70` became `text-ink/70`.
- **Lines and surfaces:**
  - `border-white/*` became `border-border` or `border-input`.
  - `bg-white/[0.06]` and `[0.12]` became `bg-ink/[0.05]` and `[0.08]`.
- **Gold text:** `text-lamp` became `text-ochre`, because gold leaf is too faint on plaster. The Roast it button keeps `bg-lamp`.
- **Fix it:** the button is ink with card-coloured text, like Revise, and its "5 credits" label is `text-card/70`.
- **Errors:** they use `text-destructive`.

No behaviour changes.

## How to run and test

`npm run typecheck` passes. Checked in Chrome in mock mode (`MOCK_MODE=true`):

1. Started an edit on a project with the 10-second demo clip; the mock editor finished it.
2. In the roast panel, chose Medium and clicked **Roast it**. It showed the headline, score, three lines with timestamps, evidence and fixes, the "Keep" compliment, **Play roast** and **Fix it · 5 credits**, all readable.
3. Clicking a line's timestamp moved the video back to 0:00 and paused it.
4. There were no console errors.

Not clicked:

- **Fix it** (it spends 5 credits).
- **Play roast** (it uses speech synthesis).

## Setup outside the repo

None. Locally, `APP_BASE_URL` in `.env.local` must point at something that answers, such as `http://localhost:3000`. Uploads and the mock editor's progress callbacks use it. A dead `trycloudflare.com` tunnel there made uploads fail with "The upload was interrupted" and left edits stuck at 0%.

## Decisions and trade-offs

Colours only, using the same token mapping as Christian's light studio (`monitor.tsx`), so the panel follows the theme instead of hard-coding new colours.

## Open issues and next steps

- **Stuck jobs:** a job whose progress callback can't be reached stays queued at 0% forever, and its credits aren't returned, because nothing times stuck jobs out. A sweep that fails stale queued jobs would fix that.
- **No seeking in mock mode:** `/api/uploads/:id` doesn't answer HTTP Range requests, so the browser can't seek within videos there. Jumping back to 0:00 works; jumping to a later moment may not. Real cloud storage supports Range.

## Notes for the next agent

- The studio is light now: no `text-white` or `border-white` in studio components.
- On light surfaces, use `text-ochre` for gold text and keep `bg-lamp` for fills.
