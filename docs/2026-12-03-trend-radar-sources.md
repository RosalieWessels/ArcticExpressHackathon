# Trend radar sources: web news, research, Instagram, TikTok, X and YouTube Shorts

- **Date:** 2026-12-03
- **Author:** Sangeeths
- **Written with:** Claude Code
- **Branch / PR:** `feature/trend-sources`
- **Area:** `lib/keenable/trends.ts`, `app/api/trends/*`, `lib/mcp`, `lib/projects/store.ts` (Oljen), `types/index.ts`, dashboard Trend radar (Christian)

## Summary

The Trend radar now has a **Sources** setting. A creator chooses where stories come from: **Web news**, **Research** (arXiv papers and Hugging Face releases), **Instagram**, **TikTok**, **X** and **YouTube Shorts**. The choice is saved per creator. "Find stories" and new watches both use it, and every headline shows a platform badge plus, for social posts, the account that posted it. This builds on [the trend radar](2026-12-03-keenable-trend-radar.md).

## Why

Creators asked to pick what kind of trends they see. Short-form creators care what's moving on social platforms as much as in the news. Research sources catch papers and model releases before the press covers them.

## What changed

- **`types/index.ts`:**
  - `trendSources` and `TrendSource`.
  - `TrendSettings { sources }`.
  - `TrendWatch.sources`.
  - `TrendItem.sourceType` and `TrendItem.author`.
- **`lib/schemas.ts`:** `trendSource`, `trendSourceList` (at least one, no duplicates), `trendSettingsInput`, and optional `sources` on `createTrendWatchInput`.
- **`lib/projects/store.ts`** (Oljen's area): `getTrendSettings` and `saveTrendSettings`, kept in memory or in Firestore at `users/{uid}.trendSettings`.
- **`lib/keenable/trends.ts`:**
  - **`getTrendSettings`, `saveTrendSettings`:** the default is all six sources.
  - **`findBreakingNews(user, niche, sources?)`** runs one Keenable search per source in parallel. `sourcePlans` defines what each one searches:

    | Source | Query | Window | Kept |
    | --- | --- | --- | --- |
    | Web news | "breaking news in …" (short niches), with social platforms excluded | 24 h | up to 10 |
    | Research | `site` arxiv.org and huggingface.co | 72 h | up to 3 each |
    | Instagram, TikTok, X | `site` per platform | 48 h | up to 4 each |
    | YouTube | `site` youtube.com, query "… shorts"; keeps `/shorts/` links when there are any | 48 h | up to 4 |

    The per-source limits stop one source from crowding out the others. Results are merged, deduplicated by URL, grouped by story, and capped at 24. One failing source doesn't fail the search; it only fails if every source fails.
  - **Social posts:** page titles name the account ("Name (@handle) • Instagram reel", "Name on X: …", "Name | caption"). Those become `author`, and the headline comes from the post's text, with the "likes, comments - user on date:" and "Name on X:" prefixes stripped.
  - **Language:** social posts get only the script check of the language filter, because they're too short for the English-word check.
  - **Watches:** each watch copies the sources onto itself. Its Keenable monitor searches the whole web, minus unchosen social platforms, when Web news is chosen. Otherwise it searches only the chosen platforms and research sites (`includeDomains`). The watch's feed starts with a multi-source search for those sources. Monitor results get `sourceType` from their URL.
- **Routes:**
  - `GET` and `PUT /api/trends/settings`.
  - `GET /api/trends` takes an optional `?sources=news,x`, which overrides the saved setting for one search.
- **MCP:** `find_breaking_news` and `watch_niche` take optional `sources`.
- **`components/dashboard/trend-radar.tsx`** and `app/globals.css`:
  - A "Sources" group of checkboxes, split into Web and Social. Each change is saved immediately and undone if the save fails. The last source can't be unticked.
  - Platform badges and "by @account" on headlines.
  - Each watch lists its sources.
  - The results heading now reads "Fresh in "…"".
  - **Fixed:** the feed now reloads right after a watch is created. Before, it stayed empty until Refresh.
  - **Fixed:** the badge for a watch's first headlines read "Last 24 H" because of CSS capitalization. It now reads "Recent", since social posts can be up to two days old.

## How to run and test

`npm run typecheck` passes. Tested with the dev server and the live Keenable API:

- **Each platform:** a per-site search with a recent `publishedAfter` returned fresh results for instagram.com (reels), x.com (posts), youtube.com (Shorts), tiktok.com (mostly `/discover/` topic pages with date-only times), arxiv.org and huggingface.co.
- **All six sources:** "AI tools for students" returned 24 items: 7 news, 4 Instagram, 4 X, 4 TikTok, 3 YouTube and 2 research.
- **One search's sources:** `?sources=x,youtube` for "Claude Code" returned only X posts and Shorts.
- **Settings:** an empty list is refused with "Choose at least one source.".
- **Dashboard in Chrome:**
  - With Web news, Research and TikTok unticked, "Find stories" for "Claude Code" showed only Instagram, X and YouTube posts, with badges and authors. Seven X posts about one release were grouped as "+7 outlets".
  - **Watch this niche** filled the feed immediately, and the watch showed "Sources: Instagram, X, YouTube Shorts".
  - Delete worked, and there were no console errors.
  - Afterwards the test watch was deleted and the settings were put back to all sources.

Not verified:

- Monitor results from a source-restricted watch (`includeDomains`) arriving on later runs.
- Firestore mode (typechecked only).

## Setup outside the repo

None beyond `KEENABLE_API_KEY`. Each "Find stories" now makes up to 7 Keenable searches (one per source, two for research) instead of 1, so it uses more Keenable credits.

## Decisions and trade-offs

- **Instant search makes one search per source.** Keenable's `search()` takes a single `site`. Monitors accept a list (`includeDomains`), so each watch stays one monitor.
- **Social posts use the niche as written,** without "breaking news in": posts aren't phrased like news. YouTube adds "shorts" to the query.
- **Longer windows for social (48 h) and research (72 h).** Their dates are less precise; TikTok and arXiv often give only a date. The badge for a watch's first headlines says "Recent" rather than a fixed time.
- **The default is every source,** so the feature shows its full range at first use. Creators narrow it down.

## Open issues and next steps

- TikTok results are mostly `/discover/` topic pages, not single videos. They show what's trending, but **Make a video** on one uses a topic page as the research source.
- More sources are easy to add in `sourcePlans`, for example Reddit, which returned fresh threads in testing, or LinkedIn.
- Rank across sources, for example by engagement, instead of newest first.

## Notes for the next agent

- Add a source in three places: `trendSources` in `types/index.ts`, `sourcePlans` and `sourceOf` in `trends.ts` (plus `socialSites` for a platform), and the labels in `trend-radar.tsx`.
- `snippetMaxLength` must be between 180 and 10000, or Keenable answers 400.
