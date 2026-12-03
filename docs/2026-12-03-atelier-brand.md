# Rename to Atelier, with the doorway logo

- **Date:** 2026-12-03
- **Author:** Christian
- **Written with:** Claude Code
- **Branch / PR:** `christian/atelier-brand`
- **Area:** `components/brand/logo.tsx`, `app/icon.svg`, `app/layout.tsx`, `components/site-header.tsx`, `components/landing/closing.tsx`; small text changes in `components/auth-gate.tsx` (Oljen) and `components/dashboard/connect-claude.tsx` (Sangeeths)

## Summary

The product is now called **Atelier**. The new mark is an arched doorway made of three flat pieces with a dot standing in the opening, shown in the header, footer, favicon and page titles.

## Why

"Creator Studio" was generic. The team wanted a name that keeps human creativity at the centre while promising the full production suite, in the spirit of DaVinci Resolve. An atelier is an artist's workshop: the creator brings the vision, the workshop does the production.

## What changed

- `components/brand/logo.tsx` (new): `LogoMark` (the doorway: crown in aurora green, pillars in aurora blue and violet, the creator dot in lamp amber; `mono` prop for one-colour use) and `Logo` (mark plus "Atelier" wordmark in Archivo extra-wide, inheriting the text colour).
- `app/icon.svg`: the favicon is the mark, padded to a square.
- `app/layout.tsx`: page titles `Atelier` and `%s | Atelier`.
- `components/site-header.tsx`, `components/landing/closing.tsx`: the logo replaces the Lucide aperture icon and the old name.
- `components/auth-gate.tsx`, `components/dashboard/connect-claude.tsx`: user-facing text says Atelier.

## How to run and test

- `npm run typecheck` passes.
- Checked in headless Chrome: the header over the hero sky and on light app pages, the footer, the favicon (200) and page titles. No console errors.
- The mark was checked at 128, 64, 32, 24 and 16 px on the night and snow backgrounds, in colour and in one colour.

## Setup outside the repo

None.

## Decisions and trade-offs

- **Figma-style construction:** a few flat shapes, each its own colour, that read as one symbol. In one colour the doorway reads as a stylised "A".
- **Identifiers unchanged on purpose:** the npm package name, the MCP server name (`creator-studio`, which people use in `claude mcp add`), Creem external IDs and metadata, Firestore paths and Boat labels still say creator-studio, so nothing connected breaks on demo day.

## Open issues and next steps

- **Sangeeths:** two backend strings users can see still say "Creator Studio": the `create_reel` MCP prompt in `lib/mcp/index.ts` and the style product description in `lib/creem/styles.ts`. Update them when convenient; existing Creem products keep their old description until republished.
- The README and older docs still use the old name.
- Do a trademark and domain check before using the name beyond the hackathon.

## Notes for the next agent

- Use `Logo` or `LogoMark` from `components/brand/logo.tsx` rather than drawing the mark again. Keep `app/icon.svg` in step with its paths.
- The wordmark takes its colour from the parent (`text-white` on night backgrounds, ink on snow).
