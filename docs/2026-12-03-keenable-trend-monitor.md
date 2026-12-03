# Keenable trend monitor: catch breaking stories in a creator's niche first

- **Date:** 2026-12-03
- **Author:** Christian (spec); Sangeeths builds it
- **Written with:** Claude Code
- **Branch / PR:** spec only, no code yet. Build on a feature branch, for example `feature/keenable-trend-monitor`, and open a PR into `main`.
- **Area:** `lib/keenable`, new `app/api/trends/*`, new `app/api/webhooks/keenable`, `lib/mcp`, `lib/projects/store.ts` (Oljen's area), dashboard and studio UI (Christian's area)

## Summary

A creator enters their niche (for example "AI, machine learning, developer tools") and Creator Studio watches the web for them using **Keenable Monitors**. New headlines arrive ranked by importance, grouped by story, with a one-line summary, the source and when it was published. One click on a headline starts a project in the editing studio with that story's sources already attached as research, so the creator can be among the first to post about it.

## Why

Being early on a story is what makes short-form videos travel. If a creator in maths or tech knew within minutes that a famous open problem had been solved, the first good video about it would get the views. Today creators find stories by scrolling. A standing search over their niche turns Keenable from "look something up" into "tell me what just happened in my world", and it connects straight into our edit pipeline.

It also strengthens the main track: Keenable becomes a core product feature, not just a research button.

## User stories

1. As a creator, I type my niche once and see the freshest headlines in it immediately, without waiting for a schedule.
2. I can keep that niche watched (for example every 30 minutes), and new important stories show up on my dashboard.
3. Each headline shows: title, one-line summary, source site, how long ago it was published, an importance score, and how many other outlets reported the same story.
4. I click **Make a video** on a headline. A new project opens in the studio with the headline's sources attached as research and a starter prompt.
5. My Claude, connected over MCP, can do the same: watch a niche, read the newest stories, and start a project from one.

## Keenable APIs to use (checked against `keenable@0.5.0` in `node_modules`)

The package is already a dependency and `lib/keenable/index.ts` already creates a client with `KEENABLE_API_KEY`. Read `node_modules/keenable/README.md` (section "Monitors") and `node_modules/keenable/dist/index.d.ts` for the full types.

### 1. Monitors (the core of the feature)

A **search monitor** is a standing search: it watches the web for a topic and reports each new matching result.

```ts
import { Keenable } from "keenable";
const keenable = new Keenable({ apiKey: process.env.KEENABLE_API_KEY });

const monitor = await keenable.monitors.create({
  name: "Creator Studio: AI and machine learning",
  search: { query: "breaking news in AI and machine learning", maxResults: 20 },
  schedule: { type: "interval", value: "30m" },
  webhook: { url: `${APP_BASE_URL}/api/webhooks/keenable` },      // only when APP_BASE_URL is public HTTPS
  metadata: { app: "creator-studio", userId, watchId },             // returned on every webhook event
  idempotencyKey: `watch:${watchId}`,
});
const secret = monitor.webhook?.secret; // whsec_..., returned by create() ONLY: store it server-side

const page = await keenable.monitors.results(monitor.id, { minImportance: 3, limit: 20 });
// page.data: MonitorResult[], newest first, one per story
```

Methods on `keenable.monitors`: `create`, `list`, `get`, `update`, `delete`, `pause`, `resume`, `trigger` (run now), `runs`, `run`, `results`, `versions` (page monitors only), `deliveries`, `stats`, `bulk`.

Facts that matter for the design:

- **`MonitorResult` fields:** `url`, `title`, `author`, `publishedAt`, `acquiredAt`, `image`, `matchedAt`, `summary` (one line on what the page reports), `importance` (1 to 5 for the monitor's topic; **results under 3 are not sent**), `kind`, `sourceType` (`original` or `rewrite`), optional `text`, and from `results()` also `id` and `sameStory` (how many more results reported the same story and were left out).
- **Schedules:** `cron` (five fields, runs at least 10 minutes apart, `timezone` IANA), `interval` (`"10m"` to `"90d"`), or `once`. Without a schedule a search monitor runs only on `trigger()`.
- **A monitor only reports results found after it exists.** A brand-new monitor has no results until its first run. Call `trigger()` right after `create()`, and use the instant search below to fill the screen meanwhile.
- **Limit: 100 active monitors per Keenable organization.** Cap watches per creator (suggest 3) and delete the Keenable monitor when a watch is deleted.
- **Webhooks** are Standard Webhooks, signed per monitor. Verify the raw body with `verifyWebhook(rawBody, request.headers, secret)` from `keenable`. It throws `WebhookVerificationError` (answer 400). Drop repeats by `event.id`. Events include `monitor.result.found` (each new result as soon as it's found, in `event.data.result`), `monitor.run.completed`, `monitor.run.failed` and `monitor.disabled` (`event.data.reason`). `event.data.monitorId` and `event.metadata` identify the monitor and our `userId`/`watchId`.
- **Disabled monitors:** `monitor.disabledReason.code` is `runs_failed`, `webhook_unreachable` or `data_policy`. Show it and offer **Resume** (`update(id, { status: "active" })`).
- **Errors:** `KeenableAuthError` (`code === "missing_api_key"` without a key), `KeenableRateLimitError` (429), `KeenableInsufficientCreditsError` (402), `KeenableAPIError` 400 `invalid_request` for a bad schedule (its message names the rule).

### 2. Instant search for "what's new right now"

Use the normal search with a date filter, so the creator sees stories the moment they enter a niche:

```ts
const since = new Date(Date.now() - 24 * 3600_000).toISOString();
const response = await keenable.search("AI and machine learning news", {
  publishedAfter: since,   // freshness comes from this filter
  maxResults: 10,
  snippetMaxLength: 400,
});
// response.results: SearchResult[] with title, url, snippet, description?, publishedAt?, acquiredAt?
```

Note: `mode: "realtime"` means the **fastest response**, not the newest results. Freshness comes from `publishedAfter` (and `acquiredAfter`).

## How it fits Creator Studio

```
 Creator ── niche ──► POST /api/trends/watches ──► keenable.monitors.create + trigger
                                                     │
                 ┌───────────────────────────────────┴──────────────────────────┐
   public URL:   │ Keenable ── monitor.result.found ──► /api/webhooks/keenable  │ verify, dedupe, store
   localhost:    │ GET /api/trends ──► monitors.results(id, { minImportance: 3 }) │ poll on demand, cache 60 s
                 └───────────────────────────────────┬──────────────────────────┘
                                                     ▼
              Dashboard "Trend radar"  ──►  Make a video  ──►  POST /api/trends/:itemId/project
                                                     ▼
                       New project + researchContext (sources from the story)  ──►  Editing studio
```

**Polling works without a webhook**, so the feature runs on a laptop with no tunnel. The webhook makes it push-based once the app has a public HTTPS URL (deploy or Cloudflare tunnel, as in `docs/2026-12-03-mcp-connector-keys.md`). Only attach a webhook when `APP_BASE_URL` is public HTTPS; otherwise Keenable disables the monitor with `webhook_unreachable`.

### Contracts to add (`types/index.ts`; zod in `lib/schemas.ts`)

```ts
interface TrendWatch {
  id: string;
  ownerId: string;
  niche: string;                 // what the creator typed, e.g. "AI, machine learning"
  query: string;                 // what we send Keenable, e.g. "breaking news in AI and machine learning"
  interval: "30m" | "1h" | "6h" | "1d";
  keenableMonitorId: string;
  status: "active" | "paused" | "disabled";
  disabledReason?: string;
  createdAt: string;
}

interface TrendItem {
  id: string;                    // Keenable result id, or a hash of the URL for search results
  watchId?: string;              // missing for instant-search items
  title: string;
  url: string;
  summary?: string;
  source: string;                // hostname
  image?: string;
  publishedAt?: string;
  importance?: number;           // 1 to 5
  sameStory?: number;
  foundAt: string;
}
```

Store the webhook secret server-side only (in the watch's Firestore document, never sent to the browser). Add `saveTrendWatch`, `listTrendWatches(ownerId)`, `deleteTrendWatch`, `saveTrendItems`, `listTrendItems(ownerId, { watchId?, limit })` to the `Store` interface in `lib/projects/store.ts`, in both the memory and Firestore stores (Firestore: `trendWatches/{id}`, `trendItems/{id}`). Tell Oljen, since that file is his area.

### API routes

| Method and path | Purpose |
| --- | --- |
| `GET /api/trends?niche=…` | Instant search: fresh results for a niche (last 24 h), no monitor needed |
| `GET /api/trends/watches` | The creator's watches with status and next run |
| `POST /api/trends/watches` `{ niche, interval }` | Create the Keenable monitor, `trigger()` it, save the watch (cap 3 per creator) |
| `PATCH /api/trends/watches/:id` `{ status }` | Pause or resume |
| `DELETE /api/trends/watches/:id` | Delete the monitor in Keenable and the watch |
| `GET /api/trends/watches/:id/items` | Newest items: stored webhook items, or `monitors.results()` when polling |
| `POST /api/trends/items/:itemId/project` | Create a project titled after the headline, with a `researchContext` built from the story's sources; returns the project ID |
| `POST /api/webhooks/keenable` | Verify with `verifyWebhook`, drop repeats by `event.id`, store `monitor.result.found` items, record `monitor.disabled` |

All routes except the webhook use `requireUser` and check `ownerId`. Use the existing `route()` helper and `{"error": "message"}` errors.

### MCP tools (`lib/mcp/index.ts`)

| Tool | Does |
| --- | --- |
| `find_breaking_news { niche }` | Instant search, newest first |
| `watch_niche { niche, interval }` | Create a watch |
| `list_trend_watches` | The creator's watches |
| `get_trends { watchId?, minImportance? }` | Newest items |
| `start_project_from_trend { itemId }` | Project with research attached; then `get_upload_link` for footage |

This gives a strong agent demo: "Watch AI news for me, and when something big breaks, set up a project for it."

### UI (Christian's area: build it functional, Christian restyles)

- **Dashboard "Trend radar" panel:** niche input with example chips (Tech, AI, Machine learning, Startups, Science); the instant results list; a **Watch this niche** button with an interval select; the creator's watches with status, next run, pause, resume and delete.
- **Headline row:** title (links to the source), one-line summary, source hostname, "12 min ago", importance (for example "High" for 4 and 5), "+N outlets" from `sameStory`, and a **Make a video** button.
- **Make a video** calls `POST /api/trends/items/:itemId/project`, then routes to `/projects/:id`. The studio (`components/studio/*`) already supports a research context in the edit request. Christian will add prefilled research and a starter prompt when the project was created from a trend.

## Credits and pricing (optional)

Monitors cost Keenable credits on our account. For the hackathon, keep watches free and capped at 3 per creator. Later, charge Creator Studio credits through Creem per active watch per day, using the existing credit ledger (`lib/creem/credits.ts`).

## Order of work (deadline 18:00 EET today)

1. `GET /api/trends?niche=` instant search plus a minimal dashboard list (about 45 min). This alone demos well.
2. Watches: create, trigger, list and delete with polling through `monitors.results()` (about 1 h).
3. **Make a video** → project with research (about 30 min).
4. MCP tools (about 30 min).
5. Webhook route, only if a public URL is available.

## How to run and test

- Needs `KEENABLE_API_KEY` in `.env.local`. Without it, monitors throw `KeenableAuthError` (`missing_api_key`); show a clear message, or a mock list in demo mode as `lib/keenable/index.ts` already does for research.
- Create a watch with a short interval (`"10m"`) and `trigger()` it to see results without waiting.
- Clean up test monitors afterwards (`keenable.monitors.bulk("delete", { filter: { metadata: { app: "creator-studio" } }, dryRun: false })`), because of the 100-monitor limit.

## Setup outside the repo

- `KEENABLE_API_KEY`: the team's Keenable key (Christian has it; share it privately, never commit it).
- For webhooks only: a public HTTPS `APP_BASE_URL`. Webhook secrets come from each monitor's `create()` response and are stored per watch, not as an environment variable.

## Decisions and trade-offs

- **Monitors plus instant search.** Monitors only report results found after they exist, so instant search fills the screen on day one and monitors bring the new stories after that.
- **Polling first, webhook second.** Polling works on localhost and on the demo machine; the webhook needs a public URL.
- **Keenable's importance score and story grouping** (`importance`, `sameStory`) instead of our own ranking. They're built for exactly this, and they save time today.

## Open issues and next steps

- Which query wording gives the best results for a niche (for example "breaking news in X" against plain "X")? Try both on the first day of testing.
- Notify the creator by email or push when an item with importance 5 arrives.
- Show "Trend radar" items inside the studio as a side panel.
- Per-watch pricing through Creem.

## Notes for the next agent

- Never send the Keenable API key or webhook secrets to the browser. All Keenable calls run in route handlers or `lib/`.
- `create()` sends an idempotency key. Use `watch:<watchId>` so a retried request can't create a second monitor.
- Webhook verification needs the **raw** body: read `await request.text()` before parsing, as `lib/creem/index.ts` does for Creem.
- Keep tool and route responses fast; `trigger()` returns a queued run immediately, so don't wait for it to finish.
