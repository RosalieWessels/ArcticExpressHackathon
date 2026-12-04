# Brand deals: brands that repeatedly pay for sponsorships in your niche

- **Date:** 2026-12-04
- **Author:** Christian
- **Written with:** Claude Code
- **Branch / PR:** `christian/brand-deals`
- **Area:** new `lib/keenable/brands.ts`, `app/api/brands/*`, `app/brands`, `components/brands/*`. Cross-area, additive: `types/index.ts`, `lib/schemas.ts`, `lib/projects/store.ts` (Oljen), `lib/mcp/index.ts` (Sangeeths), sidebar and command palette, README.

## Summary

A creator enters their Instagram handle (optionally their niche) and gets a lead list of brands that **repeatedly pay for sponsorships** in their niche. Each lead has:

- **proof:** paid placements we found on Instagram, YouTube and newsletters;
- **a track record** from sponsor databases, e.g. "DataCamp sponsored 39 channels in 199 sponsored videos (discoversponsors.com)";
- **a public contact route:** a partnerships email or page, or agencies named in sources;
- **why it fits**, two reel ideas with a paid integration, and a pitch email.

Leads live in a small CRM: status (New, Contacted, Replied, Negotiating, Won, Passed), notes, **Open in email** (marks the lead contacted), **Copy pitch**, and **Make video**, which starts a studio project pre-filled. Claude can do the same through four MCP tools.

## Why

Brand deals are how creators earn. The honest first question is "who keeps paying people like me?", and that's public: paid placements say so ("Paid partnership", "#ad", "this video is sponsored by", "brought to you by"). Keenable can find those placements across channels and the brands' sponsor records, which turns guesswork into a lead list with evidence. It also makes Keenable the data layer for three creator features: Ideas, Content gaps and Brand deals.

Product rules from Chris:

- **Only paid sponsorships count.** Discount codes, affiliate links and gifts alone don't. Campus, ambassador, student, affiliate and referral programmes are excluded everywhere.
- **A brand must sponsor similar creators repeatedly.**
- **Any contact route is fine:** brands often work through several agencies, or handle it themselves.

## What changed

- **`lib/keenable/brands.ts`** (new), the pipeline, about 50–65 s with Claude and about 15 s without:
  1. **The creator.** It uses the latest Keenable content gaps analysis for the handle: niche, topics and up to 6 similar creators. Without one, Keenable reads the profile and Claude names the niche and topics. Without Claude, they come from Instagram's category line and the top hashtags. A niche typed by the creator comes first.
  2. **Paid placements.** About 20 Keenable searches in parallel, each with an `objective`:
     - Instagram per topic ("paid partnership" / "sponsored by" / #ad / #sponsored);
     - YouTube per topic ("this video is sponsored by" / "thanks to … for sponsoring");
     - newsletters per topic on beehiiv and on Substack ("brought to you by" / "sponsored by" / "today's sponsor" / "together with");
     - one Instagram search per similar creator, keeping only that creator's posts.

     A result is kept only if its text shows payment (`paidWords`). The quote is cut around the sponsorship line.

     Each placement has a `sponsorId`: the Instagram handle, the YouTube channel, or the newsletter's host. Keenable's YouTube snippets usually don't name the channel, so the video's title stands in and each video counts as one sponsor.
  3. **Brands.** Claude (Opus 5.5, low effort) names the brand that paid for each numbered placement; without Claude, patterns do it. Up to 12 candidates go on, brands with 2 or more distinct sponsors first.
  4. **Track record and contact.** Per brand, two Keenable searches:
     - how to pitch the brand for a paid sponsorship (partnerships or influencer team, sponsorship email, "work with us" page, or the agency running its creator campaigns), excluding LinkedIn;
     - sponsor-database records.

     Any source whose URL or title matches `unpaidProgramme` (ambassador, campus, student, affiliate, referral, reseller, partner program) is dropped. `recordSentences` keeps database sentences that name the brand **before** the count ("DataCamp sponsored 39 channels…"); that rule stopped other brands' numbers leaking in. If the brand's own site is in the results (`ownsHost`: the domain's name is the brand, or the brand plus a common prefix or short suffix), Keenable reads the contact page; its favicon becomes the logo.
  - **Qualifies when:** 2 or more distinct paid sponsors in the niche, **or** 1 in the niche plus a sponsor database recording 3 or more creators paid. The best 8 by score are kept. Score weighs distinct sponsors, number of channels, similar creators, recency and track record.
  - **Writing:** Claude (Sonnet 5.5, one call per brand, in parallel) writes about, category, contact (email, page, agencies), fit, two ideas and the pitch. The pitch is for a paid integration and offers a media kit and rates. Emails, links and agency names are kept only if they appear in a source Keenable returned (`verified`). `sourceFacts` provides the partnerships page and email straight from sources as a backstop. Each Claude call has a deadline worked out from the 105 s budget; on failure it falls back to templates.
  - **Saving:** leads merge into the list by brand. Status and notes are kept; ideas and pitch are kept once a lead is past New. `normalize` fills new fields on leads saved by older code.
  - **Demo data:** without `KEENABLE_API_KEY`, two fictional brands with `.demo` sponsors.
- **Types** (`types/index.ts`): `BrandLead` (with `channels`, `sponsorCount`, `trackRecord`, `contact.agencies`), `BrandEvidence` (with `channel` and `audience`), `BrandIdea`, `BrandScan`, `BrandLeadStatus`, `BrandSignal` ("paid partnership" or "sponsored") and `BrandChannel`.
- **Schemas, store, routes, MCP:**
  - Schemas: `brandScanInput`, `updateBrandLeadInput`.
  - Store: `brandLeads/{id}` and `brandScans/{id}` in memory and Firestore.
  - Routes: `GET`/`POST /api/brands`; `GET`/`PATCH`/`DELETE /api/brands/:leadId`; `POST /api/brands/:leadId/ideas/:index/project`.
  - MCP tools: `find_brand_deals`, `list_brand_leads`, `update_brand_lead`, `start_project_from_brand_idea`.
- **UI** (`components/brands/brand-deals.tsx`):
  - the scan form with staged progress;
  - status filter chips;
  - rows with logo, fit line, paid placements and channels, and a status select;
  - an expanding detail: "Sponsors on", track record, website, proof (channel, sponsor, audience, signal), reel ideas with **Make video**, the reach-out block (email, partnerships page, agencies, or a fallback hint), the pitch, and notes.

  "Brand deals" is in the sidebar under Insights and in the command palette (`G B`).

## How to run and test

- `npm run typecheck` and `npm run build` pass.
- **Live run (Keenable and Claude), @chrispathway, no niche given** (read as "Tech, AI and student learning"): 65 s; 80 paid placements (19 Instagram, 25 YouTube, 36 newsletter); 8 brands qualified:
  - **DataCamp:** 6 placements; discoversponsors says 39 channels and SponsorRadar 28 creators; `media@datacamp.com`.
  - **HubSpot:** YouTube and newsletters, 57 channels; `creators@hubspot.com` and its co-marketing request form.
  - **Genspark:** 155 channels.
  - **SciSpace:** 25 creators and 93 deals.
  - **Crusoe:** 16 channels; its partners page.
  - **i10x, Perplexity and Bluedot.**

  No campus, ambassador or affiliate pages appeared. The pitches name the creator's TechMaxxing series and real sponsored channels.
- **Earlier runs that shaped the rules:**
  - An Instagram-only version counted discount codes and returned affiliate and ambassador pages.
  - A version that counted any number on a sponsor-database page credited Anthropic's and Milk Makeup's numbers to other brands. That led to the brand-before-count rule.
  - "Ambi" matched ambirobotics.com. That led to `ownsHost`.
- `PATCH` saves status and notes, and an empty `PATCH` returns 400. **Make video** returns 201. `tools/list` shows the four MCP tools.
- **In Chrome** at 1440 px and 390 px: list, filters and expanded lead with no horizontal overflow. The only console errors are brand favicons that sites block cross-origin; those fall back to the brand's initial.
- **Not verified:** Firestore mode (typechecked only), and a real email send. **Open in email** is a `mailto:` link.

## Setup outside the repo

- `KEENABLE_API_KEY` (Sangeeths has it).
- `ANTHROPIC_API_KEY` for niche reading, brand naming and writing (Rosalie has it; Chris added one locally). Without it the feature still works, with pattern-named brands and template pitches.

## Decisions and trade-offs

- **Search, not profile reads.** Reading peer profiles with a Keenable prompt and schema failed 3 of 3 times and took about 28 s. Searches take about 0.5–1 s each and return the sponsorship text itself.
- **Three channels.** Instagram paid posts are sparse in search, while YouTube descriptions and newsletter issues state their sponsor plainly. Newsletters are a good proxy for brands with real sponsorship budgets, as Chris suggested.
- **Sponsor databases from snippets.** SponsorRadar pages fetch as navigation only, but their search snippets carry the counts, so we read snippets.
- **Claude for judgement, Keenable for facts, code for trust.** Every email, link and agency name must appear in a Keenable source.
- **Free for now:** scans spend no credits. A Claude-backed scan could cost a credit later, like roast.

## Open issues and next steps

- YouTube placements count per video, not per channel, when Keenable doesn't name the channel. Two videos from one channel would count as two sponsors. Reading the video pages would fix it, at about 1 s per page.
- Brand names that are common words can still pick up another organisation's database line ("Bluedot" vs "Bluedot Impact").
- Leads saved by an earlier version of a scan stay in the list until removed; there's no automatic re-check against the current rules.
- **Other data sources:**
  - **Sponsor and newsletter databases:** Who Sponsors Stuff and SponsorGap (newsletters), SponsorRadar (YouTube); their full records need a paid account.
  - **Influencer platforms:** Modash, HypeAuditor or CreatorIQ (paid APIs with brand mentions).
  - **Podcast ad trackers:** Podscan and Magellan AI.

## Notes for the next agent

- Run `BRANDS_DEBUG=1 npm run dev` to log stage timings, placements per channel and which brands qualified.
- A content gaps analysis for the same handle improves results (similar creators count most), so run gaps first in demos.
- Keep `verified`, `sourceFacts` and `unpaidProgramme` as the only gates for contact details.
