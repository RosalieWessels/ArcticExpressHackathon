# Content gaps: what similar creators post that you don't, and what to post next

- **Date:** 2026-12-03
- **Author:** Sangeeths
- **Written with:** Claude Code
- **Branch / PR:** `feature/content-gaps`
- **Area:** `lib/keenable/gaps.ts`, `app/api/gaps/*`, `app/gaps`, `components/gaps/*`, `lib/mcp`, plus cross-area changes in `lib/projects/store.ts` (Oljen), `types/index.ts`, `lib/schemas.ts`, `app/globals.css`, and the app shell and home (Christian)

## Summary

A creator enters an Instagram handle and gets a map of their content:
- their topics;
- similar creators found through those topics;
- **gaps**: topics that several similar creators post about and the creator hasn't covered.

Each gap and each strong existing topic becomes a "Post next" idea. An idea has a title, a hook, the evidence (which creators, and the best like count we found) and real peer reels as proof. **Make a video** starts a studio project with those reels attached as research. The creator's Claude can run the same thing through two MCP tools.

## Why

A creator's real question is "what should I post next?", and the honest answer is what is working for people like them that they haven't done yet. The Trend radar covers what is new. Content gaps covers what is proven in the creator's niche and missing from their feed. Both feed the same edit pipeline.

## What changed

- **`lib/keenable/gaps.ts`** (new): the pipeline, saving and reading analyses, projects from ideas, and demo data. The pipeline runs in four stages, each in parallel with a time budget and an overall cap of about 85 s:
  1. **The creator.** Three fetches of their Instagram profile page run together:
     - the page itself, giving name, followers, post count, bio and about 12 recent posts with captions;
     - the same page with a prompt and a strings-only schema, giving their 5–7 topics;
     - the same page again, asking for topics their niche posts about that they haven't covered. These are only candidates.

     Topics are merged when they overlap. A niche vocabulary is built from words that recur across their posts and bio. Lifestyle topics (motivation, student life and similar) stay on the map but don't drive the search, unless most of the creator's posts are lifestyle. For a mindset or travel creator, lifestyle *is* the niche, so every topic drives the search and lifestyle gaps are allowed.
     Search queries start with the topic's name. The suggested query is sometimes a fragment of a caption.
  2. **Similar creators.** Two Instagram-only searches per core topic: the topic, and the key words of the creator's own post on it. Accounts are kept only when their captions share the creator's niche vocabulary. Brands, events, admissions offices and accounts under 1K followers are dropped.
  3. **Their topics.** The 8 most relevant peers' profiles are read the same way as stage 1. Their topics that the creator lacks become gap candidates, together with the suggestions from stage 1.
  4. **Proof.** One Instagram search per candidate (up to 9). A candidate becomes a gap only with enough creators in the niche posting about it. A Keenable suggestion, which is niche-aware, needs 2 distinct creators. A topic taken from one peer's profile, where junk like "Brands" came from, needs 3, or 2 plus a reel with 500 or more likes. At most 3 gaps are kept. Idea titles and hooks are written at the same time by a prompt on the creator's profile, then checked for length and loops, with a template as fallback.

  Every idea is backed by at least 2 creators that the graph shows, and its "why" line counts exactly those creators.
- **Creator photos and reel thumbnails** (added on `feature/gaps-creator-photos`):
  - `addGapImages` and `POST /api/gaps/:analysisId/images` fill in `GapPeer.image` and `GapPost.image` after the analysis, so the map appears first and the pictures fade in.
  - Keenable returns a page's main image when it reads an Instagram profile (the photo) or a reel (its thumbnail). Peers whose profiles were already read in stage 3 get their photo for free; the rest, plus up to 32 reels, are fetched 8 URLs per call.
  - It runs once per analysis (`imagesAddedAt`), and the images are saved with it.
  - In the UI, similar creators appear as photos on the map. Clicking one opens a card with **Open on Instagram** and their reels, each linking straight to the reel. Proof reels in the idea cards show their thumbnails.
- **Store** (`lib/projects/store.ts`, Oljen's area, additive): `saveGapAnalysis`, `getGapAnalysis`, `listGapAnalyses`, kept in memory or in Firestore `gapAnalyses/{id}`. Queries filter by owner and sort in memory, so no composite index is needed.
- **Routes:**
  - `POST /api/gaps { handle }` returns 201 with the analysis; `maxDuration` is 120.
  - `GET /api/gaps` lists the creator's past analyses.
  - `GET /api/gaps/:analysisId` returns one analysis.
  - `POST /api/gaps/:analysisId/ideas/:ideaId/project` starts a project.
- **Projects from ideas:** saved on `project.trend` with `itemId` `gap:<analysisId>:<ideaId>`. The page also hands the brief and research to the studio through `savePrefill` (Christian's `components/studio/prefill.ts`), the same way Ideas does. The studio opens with the reel brief in "Describe your video" and the proof reels ticked under Research.
- **MCP:** `find_content_gaps { handle }` and `start_project_from_gap { analysisId, ideaId }`. README tool list updated.
- **Types and schemas:** `GapPost`, `GapTopic`, `GapPeer`, `GapIdea`, `GapAnalysis`. `instagramHandle` accepts "x", "@x" or a profile URL and normalizes it.
- **UI** (`app/gaps/page.tsx`, `components/gaps/*`, `.gaps-*` in `app/globals.css`):
  - A handle field, past analyses as chips, and shareable `/gaps?id=` links.
  - A staged loading view for the 20–45 s wait.
  - The creator's header.
  - A hand-drawn SVG map: the creator in the centre, their topics, gaps marked in gold with a dashed outline and pulse, and similar creators linked to their topics. Hovering highlights; clicking a topic filters the ideas.
  - "Post next" cards with proof reels and **Make a video**, and a list of similar creators.
  - It follows Christian's Renaissance design and is linked from the app sidebar and Home (Christian's area, small changes).

## How to run and test

`npm run typecheck` passes. Tested live against Keenable through `POST /api/gaps` and a tsx runner:

- **@chrispathway** (tech, AI, quant, statistics), 33–41 s:
  - Similar creators: @quant_kyle, @quantguild, @quantchics, @themathsmatriix, @ssamx.04, @pirknn, @dailymathvisuals, @cloud9.markets and others.
  - Gaps: Fine-tuning LLMs (3 AI creators), Quantitative Projects (4 quant creators), Stats career roadmap (3) and, in another run, Stochastic Processes (3 creators, best reel 1.6K likes).
  - Double-down ideas: "The 3 math formulas every AI model uses" (best similar reel 49K likes) and a quant portfolio episode (51K).
- **In the browser:** a live run of @chrispathway took about 40 s. It showed:
  - 5 topics, 12 similar creators and 3 gaps (Building Neural Networks, Transformer Attention Mechanisms, System Design Basics);
  - ideas with proof reels and real like counts (851, 780 and 49K).

  **Make a video** opened the studio prefilled. There were no console errors.
- **@jayshetty** (mindset), 40–46 s:
  - Similar creators were relationship and mindset coaches (@melrobbins, @lewishowes, @drjoedispenza).
  - The ideas were double-downs. No gap passed the evidence check in these runs.
- **Unreadable profiles:** @doyoutravel and @nickdigiovanni returned "We couldn't read @x" because Keenable couldn't fetch those profiles.
- **@liftwsarah** (fitness and food), 40 s:
  - Gaps: training to failure (best reel 120K likes), deadlift form fixes (16K) and creatine (4 creators).
  - Double down: body recomposition meal prep (205K).
- **First version (fixed):** it found study-vlog accounts as peers and "Brands" and "Events" as gaps, with @unilever as proof, and counted search hits as creators.
- **Other checks:**
  - Mock mode (no key) returns a demo analysis with `.demo` handles.
  - A missing profile returns 404.
  - Another user's analysis returns 404.
  - Starting a project from an idea returns 201 with the proof reels as research.

Not verified:

- **Firestore mode:** typechecked only.
- **Large lifestyle creators:** they can get no gaps, as with @jayshetty. Their captions are quotes, which match fewer creators.

**Photos:** on a saved @chrispathway analysis, the first call took 20 s and found photos for 9 of 12 similar creators, thumbnails for all 12 proof reels and 19 of 21 other reels. A second call returned instantly.

## Setup outside the repo

None beyond `KEENABLE_API_KEY`. One analysis makes about 30 Keenable calls (searches plus profile fetches with prompts), so it uses noticeably more Keenable credits than a trend search. It doesn't charge app credits yet.

## Decisions and trade-offs

- **No per-reel performance scores.** Keenable gives like counts only when a search snippet carries them, which is about one post in three, and never views for Instagram. We show likes where they're real and otherwise argue from how many similar creators post about a topic. Nothing is estimated or made up.
- **Keenable proposes, search verifies.** The topic and gap suggestions come from Keenable's fetch prompts, which is why the app needs no language model of its own. A gap only reaches the creator when Instagram search finds several creators in the niche posting about it.
- **Strings-only schemas.** A schema with integers, descriptions or nested arrays failed with `summary_failed`, and one looped into nonsense, so the schemas stay simple and every answer is validated.
- **Niche over popularity.** Similar creators are chosen by shared vocabulary, not by how often they appear in search, which had favoured generic lifestyle accounts.

## Open issues and next steps

- **Results vary between runs.** Keenable's cached profile copies (one run saw 395 posts and 317K followers, another 424 and 335K), topic grouping and search results all change.
- **Charging:** charge app credits per analysis through Creem.
- **More platforms:** add TikTok. Its profile gives followers and total likes, and its search snippets sometimes give views and saves.
- **Saved analyses:** cache an analysis per handle for a few hours and show its age, instead of a new chip for every run.
- **Unreadable profiles:** some public profiles can't be fetched by Keenable. Fall back to Instagram search results for the handle.
- **Map labels:** on a crowded map a creator's handle can overlap a gap label on the right edge.

## Notes for the next agent

- Instagram CDN image URLs are signed and expire after some days, so older analyses lose their pictures. Every image in the UI falls back to initials or an icon. A later fix could re-fetch them when they fail, or store copies in our own storage.

- Set `GAPS_DEBUG=1` to log stage timings, candidate clusters and rejected gaps on the server.
- Instagram search snippets that carry numbers start with "873 likes, 416 comments - handle on October 2, 2026:". Searching a reel's own caption does not return that reel's likes; it returns other posts.
- Keenable `snippetMaxLength` must be between 180 and 10000.
- Profile fetches use `maxAgeHours` (24 for the creator, 72 for peers) to stay fast. A live fetch can take 30 s.
