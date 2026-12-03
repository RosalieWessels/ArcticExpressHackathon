# Premium redesign: museum-grade software on the classical brand

- **Date:** 2026-12-03
- **Author:** Sangeeths
- **Written with:** Claude Code
- **Branch / PR:** `feature/premium-greek-ui` (not yet opened)
- **Area:** UI only. `app/globals.css`, `app/styles/*`, `app/layout.tsx`, `components/app-shell.tsx`, `components/command-palette.tsx`, `components/auth-gate.tsx`, `components/ui/*`, `components/landing/*`, `components/site-header.tsx`, `components/studio/*` (not `roast-panel.tsx`, `media.ts`, `prefill.ts`), `components/home/*`, `components/ideas/ideas.tsx`, `components/content/*`, `components/library/*`, `components/onboarding/profiles.tsx`, `components/gaps/*` (not `format.ts`), `components/account/*`, `components/dashboard/*`, `components/marketplace/*`. No API, data, schema or logic changes.

## Summary

The Renaissance look stays (Creation of Adam hero, Marcellus display serif, gold leaf, Greek key and laurel ornaments, museum plaques under paintings), but every screen now reads like a premium SaaS product: white gallery-wall surfaces with hairlines and layered shadows on a limestone page, Geist for the interface, a radius hierarchy instead of pills everywhere, one orchestrated hero entrance instead of blur-in reveals on every section, a grouped sidebar with a credits meter, and a ⌘K command palette with Linear-style `G then X` shortcuts.

## Why

The previous pass looked "vibe coded": beige cards on a beige page with no depth, pill buttons and inputs everywhere, weak contrast over the fresco in the hero, scroll reveals that left large empty gaps, and none of the product affordances (search, shortcuts, tooltips, skeletons) people expect from a paid tool. The goal was a premium feel without losing the classical identity or any feature.

## What changed

- **Tokens** (`app/globals.css`): limestone page `#f4f1eb`, white cards, warm ink `#17140f`, stone text `#6f6759`, hairline `#e6e0d4`, Aegean blue `#2e4d6f` for focus and links, gold leaf only for credits and live states. Existing token names (`snow`, `ink`, `lamp`, `gilt`, `ochre`, `cobalt`, `aurora`, `night`) are kept, so old classes still work. New: `stone`, `hairline`, shadow tokens (`shadow-xs`, `shadow-card`, `shadow-raised`), radius scale (6 / 8 / 12 / 16 / 20px), `surface` and `tabular` utilities, `.kbd`. Element defaults sit in `@layer base` so Tailwind utilities (e.g. `truncate`, `outline-none`) override them.
- **Type** (`app/layout.tsx`): Geist and Geist Mono replace Archivo; Marcellus stays for display only.
- **Area stylesheets** (`app/styles/`): the old 750-line `globals.css` is split so each area owns a file: `app.css`, `landing.css`, `studio.css`, `pages.css`, `account.css` (also holds the billing and `.sell-*` classes), `trends.css`, `library.css` (now empty, the style library uses Tailwind), `gaps.css`. They are imported at the end of `globals.css`.
- **Shared buttons, inputs, panels** (`globals.css`): 36px buttons with 8px radius (primary has a lit top edge), 40px inputs with a soft blue focus ring, white `.panel` with layered shadow, tinted `.error` and `.notice`.
- **App shell** (`components/app-shell.tsx`): sidebar grouped into Create / Library / Insights, active item marked by a white tile that slides with `motion`, a Search button with ⌘K hint, a gold credits meter with tooltip and "Top up", and a mobile top bar with credits and search. Route changes fade in.
- **Command palette** (`components/command-palette.tsx`): ⌘K / Ctrl+K opens a `cmdk` dialog listing pages, the latest 12 projects and account sections. `G` then `H/P/C/I/G/S` jumps to a page (ignored while typing). Navigation only.
- **Sign-in** (`components/auth-gate.tsx`): logo mark, Marcellus title, one-line intro, full-width button. Logic unchanged.
- **shadcn/Radix primitives** (`components/ui/`): badge, command, dialog, dropdown-menu, input, kbd, progress, separator, skeleton, tabs, textarea, tooltip, restyled to the tokens. `TooltipProvider` is mounted in the layout.
- **Homepage** (`components/landing/*`, `components/site-header.tsx`): one `motion` hero sequence with a limestone vignette behind the text so it reads over the fresco, museum-plaque credit, refined sticky header, white showpiece frames with a gold hairline, How it works as three cards with Roman numerals, pricing driven by `creditPacks`/`describePack` in `lib/creem/catalog.ts` (no prices changed), a calm closing card and a footer with a Greek key band. `components/landing/showpiece.tsx` is a small fade-up used on four large pieces only. `components/reveal.tsx` is unchanged and no longer used on the homepage.
- **Studio** (`components/studio/*`): breadcrumb header with style and credit chips, three white panels with a shared `PanelHeader` (exported from `monitor.tsx`), the stage as a dark umber room, versions as a segmented control with status chips, Aegean-blue drag-over on drop zones, animated script expander and progress.
- **Workspace pages**: shared `PageHeader`, `Plaque` and `SectionHeader` in `components/home/page-header.tsx`; project media tiles with a gilt motif chosen from the project id (no thumbnails exist in the data); Ideas as a feed with a clear sources toggle group; content and style libraries with segmented filters, dashed upload zones and skeletons.
- **Content gaps** (`components/gaps/*`): one 44px handle field with an attached Analyze button, an astrolabe loading view with step list, a profile header with tabular stats, a crisper star-chart map (topics in fresco blue, gaps in gold leaf), expandable similar creators and idea cards with a footer action.
- **Account** (`components/account/*`, `components/dashboard/*`, `components/marketplace/*`): sticky settings nav that tracks the section in view, credit packs as pricing radio cards (the middle pack is marked "Recommended" in the UI only), ledger list, Connect Claude code fields with copy, marketplace tiles and an earnings table.

## How to run and test

- `npm install`, then `npm run dev` and open `http://localhost:3000`. Use `localhost`, not `127.0.0.1`, if a stale service worker from another local app redirects you (see notes).
- `npm run typecheck` passes.
- Checked in Chrome at desktop width: homepage (all anchors, the four videos, play/pause and "Pause both"), dashboard, projects, studio (version switching, description, script toggle, revise mode, drag-over state), ideas, content library, style library, onboarding, content gaps (past-analysis chips, map hover/selection, creator cards, photo fallbacks, topic filter) and account (scrolling only). ⌘K palette opens, filters and navigates.
- Not verified: real uploads, a Keenable search, a new gaps analysis, checkout, connector key creation, and layouts below 1024px in a real narrow window (checked from layout classes and, for gaps, in an iframe). Run a full pass on a phone before a demo.
- During testing one mock edit ran on the `arctic-field-notes` project in the worktree's local store and spent 5 credits from the Creem test wallet, and two test clips ("Me at the zoo.mp4", "sample.mp4") were added to that store's style library.

## Setup outside the repo

New npm dependencies: `motion`, `cmdk`, `radix-ui`, `tw-animate-css`. No env variables, accounts or dashboards.

## Decisions and trade-offs

- **Restyle, not rewrite.** Feature components kept their state, handlers, fetch calls, field names and aria; only classes, layout wrappers and decorative elements changed. This keeps the risk of breaking features low at the cost of some leftover class-based CSS.
- **Geist over Archivo.** A precise neutral grotesk with tabular figures lets Marcellus carry the character; Archivo's width axis was no longer used.
- **Limestone, not plaster.** The page moved from yellow plaster `#f1eadc` to a cooler limestone so white surfaces stand out and the page stops reading as beige on beige.
- **One hero entrance instead of scroll reveals.** Per-section blur reveals left empty gaps and read as generated; motion now answers user actions (tabs, expanders, nav, progress).
- **Kept existing labels.** The hero keeps "Start a project" and "See how it works"; the header keeps "Open studio".

## Open issues and next steps

- Mobile pass on real devices (sidebar becomes a top bar below `lg`; studio stacks).
- `account.css` defines small helpers (`.status-dot`, `.state-chip`, `.code-field`, `.notice-warn`) that could move to `globals.css` if other areas want them.
- Crowded content-gaps maps can still overlap creator handles.
- The shared `.panel`, `.form-stack` and `.studio-button` classes are unlayered, so a few components use `!` utilities to override them. Moving them into `@layer components` would remove the need.

## Notes for the next agent

- Each area has its own stylesheet in `app/styles/`; edit that file, not `globals.css`, for area styles.
- Use `surface` for cards, `font-display` only for titles and big numerals (never bold Marcellus), `rounded-md` for controls, `rounded-lg` for cards, `rounded-full` only for avatars, dots and segmented toggles.
- Gold (`lamp`/`gilt`/`ochre`) means live, earned or precious. Don't use it as decoration.
- A service worker from another local app may be registered on `localhost:<port>` or `127.0.0.1:<port>` and serve stale JavaScript. If the page shows old code or hydration mismatches, unregister it in DevTools > Application > Service workers.
