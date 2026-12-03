# Content gaps: the creator's own photo, and fewer missing photos

- **Date:** 2026-12-03
- **Author:** Sangeeths
- **Written with:** Claude Code
- **Branch / PR:** `fix/gaps-creator-photo`
- **Area:** `lib/keenable/gaps.ts`, `lib/keenable/gap-images.ts` (new), `components/gaps/content-gaps.tsx`, `types/index.ts`

## Summary

The creator's own photo in the Content gaps header often showed initials, for example "C" for @chrispathway. Many similar creators showed initials too (8 of 12 in one run). Now:
- the photo lookup includes the creator;
- anything Keenable doesn't return on the first try is asked for once more;
- an analysis still missing photos tries again on a later visit, at most every 10 minutes.

## Why

Keenable returns a profile's photo (`page.image`) on some reads and not others. These were tested live on the analysis that showed "C":
- The analysis's own read of @chrispathway returned no image.
- Of three later reads, two returned the photo, and a fresh read (no `maxAgeHours`) did not.
- Three batches of the 8 similar creators without a photo each returned 5 or 6 photos, a different set each time. Together, the first two batches covered all 8.
- Reading the 8 profiles one per call did worse: 1 of 8.

The code took one try only, never looked up the creator's photo after the analysis, and never tried again (`imagesAddedAt` blocked every later call).

## What changed

- **`lib/keenable/gaps.ts`:**
  - **Stage 1:** if the profile read has no image, the creator's photo is taken from the two other reads of the same page (topics and suggestions).
  - **`addGapImages`:**
    - It adds the creator's profile URL when `profile.image` is missing.
    - A second pass asks again for every URL still without an image, within an overall budget of 45 s. The route's `maxDuration` is 60.
    - It saves `profile.image` too.
- **`lib/keenable/gap-images.ts`** (new, pure, used by both page and server): `imagesWanted(analysis)` is true for a Keenable analysis that has never looked up photos. It is also true when photos were looked up 10 or more minutes ago and the creator's or a similar creator's photo is still missing.
- **`components/gaps/content-gaps.tsx`:** asks for photos when `imagesWanted` says so, instead of only once per analysis.
- **`types/index.ts`:** the `imagesAddedAt` comment now says missing photos are retried later.

## How to run and test

`npm run typecheck` passes. Tested live against Keenable on a saved @chrispathway analysis that had no creator photo and photos for only 4 of 12 similar creators:

- Within 10 minutes of its first photo lookup, `POST /api/gaps/:id/images` returned the analysis unchanged in under a second, as intended.
- After 10 minutes, reloading the page in Chrome started the lookup by itself. The analysis then had the creator's photo and photos for 11 of 12 similar creators. 7 of 10 proof reels had thumbnails.
- The creator's photo URL serves a JPEG.

Not verified: a brand-new analysis end to end (it costs about 30 Keenable calls), and Firestore mode (typechecked only).

## Setup outside the repo

None. A retry fetches only the pictures still missing, up to 32 URLs, 8 per Keenable call.

## Decisions and trade-offs

- **Two passes in one request** rather than many single-URL calls: single reads returned fewer photos and took longer.
- **10 minutes between later retries,** so a profile that never has a photo doesn't cost a Keenable call on every visit.
- **Reels aren't a retry reason.** Thumbnails are retried inside the same request, but a missing thumbnail alone doesn't start a later lookup, to keep calls down.

## Open issues and next steps

- Instagram CDN image URLs are signed and expire after some days. Photos that are present but expired aren't re-fetched yet. Detecting that needs a failed image load reported from the page, or copies kept in our own storage.

## Notes for the next agent

- To check what Keenable gives for a profile, call `fetch([profileUrl], { maxChars: 500, maxAgeHours: 168 })` a few times: `page.image` comes and goes between calls.
