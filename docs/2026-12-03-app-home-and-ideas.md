# App home, sidebar shell, unified Ideas and the night theme

- **Date:** 2026-12-03
- **Author:** Christian
- **Written with:** Claude Code
- **Branch / PR:** pushed to `main`
- **Area:** `components/app-shell.tsx`, `components/page-shell.tsx`, `components/home/*`, `components/ideas/*`, `components/account/*`, `components/studio/*` (prefill, style library switch), `app/dashboard`, `app/projects`, `app/ideas`, `app/account`, `app/globals.css`; removes `components/dashboard/dashboard.tsx` and Sangeeths' `components/dashboard/trend-radar.tsx`

## Summary

App pages no longer use the marketing header. A slim sidebar (Home, Projects, Ideas, Style library, credits, Account) frames every app page. The new Home greets the creator over a live aurora, shows Ideas (stories from the niches they follow), a field to add a style reference from a link, and project tiles. Pricing, Connect Claude, the marketplace and earnings moved to Account. All app pages use a dark "night" theme.

## Why

The old dashboard stacked projects, a project form, the trend radar, Connect Claude, billing, the marketplace and earnings on one page, which felt cluttered. Home's quick headline search and the trend radar also looked like two copies of one feature.

## What changed

- `components/app-shell.tsx` (new): sidebar layout with the `theme-night` class; on phones it becomes an icon bar. `components/page-shell.tsx`: homepage is full-bleed and public, every other route gets the app shell and `AuthGate`. `components/site-header.tsx` only renders on `/`. `app/layout.tsx` no longer renders `<main>` (each shell does).
- `components/home/home.tsx`: "Welcome back" (first name from Firebase sign-in when available) over `NightSky`, `IdeasPanel`, the style-reference link form (`POST /api/library`, polls while downloading) and `ProjectsGrid`.
- `components/home/projects-grid.tsx`, `projects-page.tsx`: project tiles and an inline "New project" tile that names a project and opens the studio.
- `components/ideas/use-ideas.ts` and `ideas.tsx`: one model for ideas. Following a niche creates a Keenable watch (`POST /api/trends/watches`), which is filled with fresh stories straight away; the feed is `GET /api/trends/items`. `IdeasPanel` (Home) and `IdeasPage` (`/ideas`: niches with pause, resume and remove, and a filterable story feed) share it. This replaces `trend-radar.tsx` and Home's separate instant search; the API is unchanged.
- **Make a video:** creates the project (`POST /api/trends/items/:id/project`) and hands the starter prompt and research to the studio through `components/studio/prefill.ts` (sessionStorage, read once). The studio's direction panel opens with them filled in.
- `components/account/account.tsx` and `app/account/page.tsx`: billing, Connect Claude, the style marketplace, earnings and a link to creative profiles.
- Studio: sits beside the sidebar; the reference-link field is a compact pill; "Match my style library" is a switch in the summary; no duplicate credit count.
- `app/globals.css`: `.theme-night` redefines the semantic tokens with night values, so the older `.panel`, billing and marketplace styles turn dark too, plus a few overrides for hard-coded light colours.

## How to run and test

- `npm run typecheck` passes.
- In headless Chrome (memory data, demo auth, real `KEENABLE_API_KEY`): followed "AI" from Home, stories appeared, Make a video opened the studio with the starter prompt and 5 sources attached; Ideas, Account, Projects and Style library render in the night theme; no console errors; no horizontal overflow at 390 px.
- Not tested: Firebase sign-in name in the greeting (demo auth has no name).

## Setup outside the repo

None. Following a niche creates a real Keenable monitor when `KEENABLE_API_KEY` is set (100 per organisation, 3 per creator). Testing created one watch for "AI".

## Decisions and trade-offs

- **Follow, don't search:** the instant search duplicated the radar. Watches already seed today's stories, so one concept covers both.
- **Theme by tokens:** dark mode is a class that swaps semantic variables, so unredesigned panels follow automatically.
- **Account collects the rest:** teammates' billing, Claude and marketplace features stay reachable without crowding creating.

## Open issues and next steps

- Account, Style library and Creative profiles are dark but keep their older layouts; restyle them to match Home.
- The homepage may move to an art direction (Renaissance paintings) instead of the aurora; the app theme would follow.
- **Sangeeths:** `trend-radar.tsx` is replaced by `components/ideas/*`; the trend endpoints are unchanged.
- **Merge with trend sources and the Boat studio prompt (same day):** Sangeeths' Sources setting (web news, research, Instagram, TikTok, X, YouTube Shorts; `GET`/`PUT /api/trends/settings`) now lives on the Ideas page under Your niches, and stories show a platform badge and the posting account. Rosalie's change moved the studio prompt into `Studio` state (`prompt`, `onPromptChange`); the trend prefill sets that prompt and the direction panel keeps attaching the research.

## Notes for the next agent

- Use semantic colour classes (`bg-card`, `text-foreground`, `bg-primary text-primary-foreground`, `border-border`) on app pages, not the brand `ink` and `snow` classes, so they follow the theme.
- New app pages need no wrapper; `PageShell` adds the shell and sign-in gate.
- To open the studio with a brief, call `savePrefill(projectId, { prompt, researchContext })` before navigating.
