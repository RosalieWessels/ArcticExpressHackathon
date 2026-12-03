# Keenable trend radar: built (instant search, watches, Make a video, MCP tools)

- **Date:** 2026-12-03
- **Author:** Sangeeths
- **Written with:** Claude Code
- **Branch / PR:** `feature/keenable-trend-monitor`
- **Area:** `lib/keenable/trends.ts`, `app/api/trends/*`, `app/api/webhooks/keenable`, `lib/mcp`, plus cross-area changes in `lib/projects/store.ts` (Oljen), `types/index.ts`, and the dashboard (Christian)

## Summary

This builds the feature specified in [the trend monitor spec](2026-12-03-keenable-trend-monitor.md). On the dashboard, a creator types a niche and sees fresh headlines from the last 24 hours. They can keep the niche watched by a Keenable search monitor and see new stories ranked by importance and outlet count. **Make a video** on any headline opens a studio project with the story's sources attached as research and a starter prompt. The creator's Claude can do the same through six new MCP tools.

## Why

This makes Keenable a core product feature for the main track, as the spec explains. A creator can be among the first to post about a story in their niche, and the story flows straight into our edit pipeline.

## What changed

- **`lib/keenable/trends.ts`** (new): all trend logic, shared by the web routes and MCP.
  - **`findBreakingNews`:** instant search with `publishedAfter` set to yesterday and an `objective` that quotes the creator's words. It asks for 20 results and then:
    - keeps the last 24 hours and drops publication times in the future (Keenable pads date-only values to noon UTC);
    - drops non-English results (`looksEnglish`: Latin script plus common English words);
    - cleans excerpts (`cleanExcerpt`): strips markdown images, link targets, headings and emphasis, removes the repeated headline, and marks a cut-in start with "…";
    - groups the same story from several outlets (`groupStories`). The newest headline is kept and the others are counted in `sameStory`, shown as "+N outlets". Two headlines count as the same story when at least 55% of the shorter one's words match, or when 30% match and they share two capitalized names.

    It then returns at most 10 items and stores them so a project can start from one.
  - **The creator's own words:** the niche is free text of up to 200 characters. Up to four words get "breaking news in …"; anything longer is sent as written, for example "open-source AI models released by European labs".
  - **`createTrendWatch`, `listTrendWatches`, `setTrendWatchStatus`, `deleteTrendWatch`:** Keenable search monitors.
    - Creating a monitor sends idempotency key `watch:<id>` and metadata `{ app: "creator-studio", userId, watchId }`, then `trigger()`s the first run immediately.
    - **The first run is only a baseline.** In a live test it finished in 27 ms with 0 results, and a monitor reports only stories that appear after it exists. So a new watch's feed is filled straight away with that niche's instant-search results, saved as the watch's items with `fromSearch: true`. They're shown with a "Last 24 h" badge, and the feed lists them even though they have no importance score. When the monitor later finds the same URL, its item replaces the seeded one.
    - Each creator can have at most 3 watches.
    - If saving the watch fails after the monitor is created, the monitor is deleted so it doesn't keep running untracked.
    - Listing a creator's watches refreshes status, `nextRunAt` and the disabled reason from Keenable.
  - **`getTrendItems`:** polls `monitors.results({ minImportance: 3 })` on demand, at most once a minute per watch, and stores the items.
    - Across all watches, a failing monitor is skipped rather than failing the feed.
    - Item IDs are scoped by creator, by source (`search` or the watch ID), and by URL, so an instant search never overwrites a watch's item.
  - **`startProjectFromTrend`:** creates a project titled after the headline and saves it with `project.trend = { itemId, researchContext, starterPrompt }`. The research is the story's own source plus up to 4 related sources from a Keenable search on the headline.
  - **`handleKeenableWebhook`:**
    - Finds the watch from the event's `metadata.watchId` and checks the signature against that watch's stored secret with `verifyWebhook`. It also checks that `monitorId` matches.
    - Drops repeats through `claimEvent("keenable:<event id>")`, which reuses the `creemEvents` collection.
    - Stores `monitor.result.found` events and records `monitor.disabled`.
- **Routes** (thin wrappers around `trends.ts`):
  - `GET /api/trends?niche=`
  - `GET` and `POST /api/trends/watches`
  - `PATCH` and `DELETE /api/trends/watches/:watchId`
  - `GET /api/trends/watches/:watchId/items` and `GET /api/trends/items` (both take optional `minImportance` and `limit`)
  - `POST /api/trends/items/:itemId/project`
  - `POST /api/webhooks/keenable` (raw body, no user auth)
- **`lib/mcp/index.ts`:** six new tools: `find_breaking_news`, `watch_niche`, `list_trend_watches`, `get_trends`, `stop_watching_niche` (added beyond the spec so agents can clean up), and `start_project_from_trend`. The README's tool list is updated.
- **`types/index.ts`:**
  - New `TrendWatch` and `TrendItem` types (with `TrendItem.fromSearch` marking seeded items), and the `trendIntervals` list.
  - Optional `Project.trend`.
- **`lib/schemas.ts`:** `niche`, `trendInterval`, `createTrendWatchInput`, `updateTrendWatchInput`.
- **`lib/projects/store.ts`** (Oljen's area):
  - New `Store` methods `saveTrendWatch`, `getTrendWatch`, `getTrendWatchSecret`, `listTrendWatches`, `deleteTrendWatch`, `saveTrendItems`, `getTrendItem`, `listTrendItems`, in both the memory and Firestore stores.
  - Firestore collections: `trendWatches/{id}`, whose webhook secret is stripped by every reader, and `trendItems/{id}`.
  - Queries filter by `ownerId` and sort in memory, so no composite index is needed.
- **`components/dashboard/trend-radar.tsx`** (Christian's area; built to work, ready to restyle), rendered in `dashboard.tsx`, with `.trend-*` rules appended to `app/globals.css`. It has:
  - A niche input with example chips.
  - Instant results.
  - **Watch this niche** with an interval choice.
  - A watch list with pause, resume and delete.
  - A feed of watched headlines that refreshes every 60 seconds while the tab is visible.
  - Headline rows with importance, "+N outlets" and **Make a video**.
- **`.env.example`:** `KEENABLE_TREND_WEBHOOKS`.

## How to run and test

Set `KEENABLE_API_KEY` in `.env.local` and run `npm run dev`. Without a key, every trend call returns demo headlines marked `provider: "mock"`. `npm run typecheck` passes.

Verified against the live Keenable API with the dev server in demo auth mode:

- **Instant search:** "AI and machine learning" and "machine learning" each returned 9 to 10 headlines from the last day, newest first.
- **Watches:**
  - Creating one returned 201 with a real `mon_…` ID and `nextRunAt`.
  - Pause and resume returned 200.
  - Delete returned 200, and a second delete returned 404.
  - The 3-watch cap and input validation return 409 and 400 with messages.
- **Make a video:** returned 201 with a project, 5 research sources and a starter prompt. `project.trend` is saved.
- **Webhook:** a garbage body or an unknown watch returns 400 JSON.
- **Dashboard, clicked through in Chrome:** **Find stories**, **Watch this niche**, pause, resume, delete and **Make a video** all worked with no console errors. A new "Startups" watch showed 10 headlines immediately.
- **Excerpt cleanup and story grouping:** checked on real headlines. Three OpenAI cybersecurity headlines became one with "+2 outlets", and three Discovery Loop funding headlines became one. Different Anthropic stories stayed separate.
- **MCP tools:** tested in-process against `createMcpServer` with mock data. All six tools are listed, and the success and error paths pass. The live `/api/mcp` endpoint needs a connector key (`CONNECTOR_KEY_REQUIRED=true`).
- Every test monitor was deleted afterwards.

Not verified:

- Real monitor results arriving after a later run. A test watch was polled for 8 minutes and got none, because its first run was a baseline (see above). New stories should arrive on the next scheduled runs.
- The webhook path with a real signed Keenable delivery, which needs a stable public URL.
- The Firestore store implementations, which typecheck but ran only in memory mode.
- The dashboard panel in a browser. `/dashboard` returns 200, but the buttons were not clicked.

## Setup outside the repo

- `KEENABLE_API_KEY`: the team's Keenable key (Christian has it).
- `KEENABLE_TREND_WEBHOOKS=true`: optional. It attaches a webhook to new monitors, but only when `APP_BASE_URL` is public HTTPS. Webhook secrets are stored per watch, never in env vars.
- Keenable monitors cost credits on the team account. The limit is 100 active monitors per organization. To clean up leftovers, run `keenable.monitors.bulk("delete", { filter: { metadata: { app: "creator-studio" } }, dryRun: false })`.

## Decisions and trade-offs

- **Webhooks are opt-in, unlike the spec**, which attaches one whenever `APP_BASE_URL` is public HTTPS. Our `APP_BASE_URL` is often a temporary `trycloudflare.com` tunnel. When it goes away, Keenable disables the monitor with `webhook_unreachable`. Polling works everywhere, so it's the default.
- **The query wording is "breaking news in <niche>".** In a side-by-side test it returned story headlines, where the bare niche returned more evergreen pages. This answers one of the spec's open questions.
- **`publishedAfter` takes a date (`YYYY-MM-DD`)**, so we filter to 24 hours on the returned timestamps ourselves.
- **Instant-search items are stored** so **Make a video** works on them too. They have no importance or outlet count, because Keenable provides those only for monitor results.
- **Projects keep the research on `project.trend`.** The studio can prefill research and the prompt from it; that part is Christian's.

## Open issues and next steps

- **Studio prefill (Christian):** read `project.trend.researchContext` and `project.trend.starterPrompt` in the studio, and send them with the first edit request.
- **3-watch cap:** the check isn't atomic, so two simultaneous requests could both get through. That's fine for the demo.
- **Grouping is a heuristic:** a story worded very differently by two outlets can still appear twice.
- **Language:** the language filter is rough. It removes non-Latin scripts and text without common English words, but may still let other Latin-script languages through. It also means non-English creators get no results; make the language configurable if needed.
- **Dashboard gaps:** the watch list doesn't show the cap or how many watches are left, and a watch has no "last checked" time.
- **Later features from the spec:** notifications for importance-5 stories, and per-watch pricing through Creem.

## Notes for the next agent

- All Keenable calls run on the server. Never send the API key or a watch's webhook secret to the browser. `getTrendWatch` and `listTrendWatches` strip the secret, and only `getTrendWatchSecret` returns it.
- A new monitor reports only results found after it exists. `createTrendWatch` triggers a run, and the first results take a few minutes.
- A watch's `keenableMonitorId` starts with `mock-` when it was created without a key. Those watches never call Keenable.
- The poll cache (`lastPolled`) lives in process memory. After a restart, the first feed load polls again, which is harmless.
