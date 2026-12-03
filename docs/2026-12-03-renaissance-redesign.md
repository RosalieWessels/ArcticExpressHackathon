# Renaissance redesign: Creation of Adam hero, plaster and ink, classical ornaments

- **Date:** 2026-12-03
- **Author:** Christian
- **Written with:** Claude Code
- **Branch / PR:** pushed to `main`
- **Area:** UI only: `app/globals.css`, `app/layout.tsx`, `app/icon.svg`, `components/brand/*`, `components/landing/*`, `components/home/*`, `components/app-shell.tsx`, `components/site-header.tsx`, `components/studio/*.tsx` (colour only), `public/art/*`. No backend, API or data changes.

## Summary

The whole site moves from the Arctic night look to a Renaissance workshop: plaster walls, warm ink type, fresco colours and gold-leaf details. The homepage opens on Michelangelo's two hands (the creator reaching out, the workshop reaching back), labelled "You: the idea" and "Atelier: the craft". The app uses the same palette, including the studio, which is now light like the rest of the app.

## Why

Atelier is an artist's workshop, and the Creation of Adam is a direct picture of the product: human creativity on one side, the studio's capability on the other. The aurora tied the brand to the hackathon venue rather than to the craft.

## What changed

- **Palette** (`app/globals.css`): plaster `#f1eadc`, warm ink `#1d1915`, fresco blue `#46637f`, fresco sage `#7d9d79` (ready and success), gold leaf `#c9a050` (live states) and a gilt hairline `#b08a45`. The semantic tokens keep their names, so every panel (including billing, marketplace and connector styles) follows. A faint paper grain sits on the body. The night theme and sky styles are gone.
- **Type:** Marcellus (a Roman inscriptional serif, one weight) for display via `font-display`; Archivo at normal width for body and UI. All `font-wide` and `font-semiwide` uses were switched, and weight classes beside them removed (Marcellus must never be faux-bolded).
- **Logo** (`components/brand/logo.tsx`, `app/icon.svg`): the doorway arch in ink with the creator dot in gold.
- **Ornaments** (`components/brand/ornaments.tsx`): `Meander` (Greek key band), `Column` (Ionic column) and `Laurel` (sprig), thin gold line SVGs using `currentColor`.
- **Homepage:** `hero.tsx` is the painting itself: a full-screen crop of the Creation of Adam (`public/art/creation-hero.webp`) with the headline and buttons set in ink on the plaster sky, a light plaster wash behind the text, and a museum caption. The image and its hand labels ("You: the idea", "Atelier: the craft") share one wrapper that covers the screen and is shifted so the touch point (41.5% across, 73% down the image) stays centred; labels are positioned in image percentages so they stay on the hands at every width. Phones get a separate inset row of labels so nothing is clipped. `StudioShowcase` follows with a Greek key band and `StudioShowcase` (the studio window in a gilded frame). How it works uses Roman numerals on a gold track over a faint sheet of Leonardo's studies. `closing.tsx` is the School of Athens fading into the wall, with a plaque between two columns and a credits line for the paintings. `night-sky.tsx` and `horizon.tsx` were removed.
- **Studio (light):** `studio.tsx`, `media-bin.tsx`, `monitor.tsx` and `direction-panel.tsx` moved from white-on-umber to the light palette: card surface, ink text, `border-border`/`border-input` lines, ink primary buttons, the empty preview stage in `bg-muted`, and only the rendered video on black. Errors use `text-destructive`. A new token, `--ochre` (`#85631f`, `text-ochre`), is the darker gold for progress percentages and low-balance text, because gold leaf is too faint on plaster.
- **App:** the shell drops the night theme; Home's banner is the near-touching fingers on plaster; the Projects page hangs Vermeer's *The Art of Painting*; the homepage studio mock (`components/landing/studio-window.tsx`) is light like the real studio (card surface, ink text). It stands out through the gilded frame, a soft lifted shadow, a `bg-muted` stage behind the reels with a faint blur of the footage, and a gold ring on the edited reel. `ComparePlayer` takes `tone="light"` for this; the default is still dark. A dark umber and a walnut brown were tried and rejected as too heavy.
- **Spacing:** landing sections use `py-14 sm:py-20`; gaps between headings, copy and demos were tightened across the studio, how-it-works, features (shorter sticky demo frame), before-after, pricing and closing sections.
- **Images** (`public/art/`, WebP, about 1 MB in total): crops of the Creation of Adam, the School of Athens, Vermeer's *The Art of Painting* and a Leonardo study sheet. The 2.1 MB original upload was replaced by these crops.

## How to run and test

- `npm run typecheck` and `npm run build` pass.
- Checked in headless Chrome at 1440×900, 1280×720 and 390×844: the headline, buttons and both hands are all visible on first load at every size, the headline sets on three lines on phones, no horizontal overflow, no console errors. App Home, Ideas, Projects and the studio were checked in the new palette.

## Setup outside the repo

None.

## Decisions and trade-offs

- **Licences:** every painting is a public-domain reproduction from Wikimedia Commons; each file's licence was checked through the Commons API before download. The footer credits the painters.
- **Crops avoid nudity:** the Creation of Adam is cropped to the arms and hands; the Vitruvian Man was not used.
- **Avoiding the generic look:** plaster and a serif were requested, so the accent is fresco blue and gold rather than the terracotta that marks templated designs.
- **One bold element per page:** the painting. Ornaments stay thin, gold and sparse.

## Open issues and next steps

- Account, Style library and Creative profiles keep their older layouts in the new palette.
- The aurora WebGL shader is gone; if anyone wants it back for the venue, it's in git history (`components/landing/night-sky.tsx`).

## Notes for the next agent

- On light surfaces use `text-ochre` for gold text; keep `bg-lamp` for dots and progress bars.
- Use `font-display` for headings and never add `font-bold` or `font-semibold` to it.
- Use `Meander`, `Column` and `Laurel` sparingly; they're decoration (`aria-hidden`).
- New paintings: check the licence on Commons first, crop away nudity, and compress to WebP into `public/art/`.
