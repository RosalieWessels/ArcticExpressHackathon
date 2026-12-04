# Atelier README and Main Track overview

- **Date:** 2026-12-03
- **Author:** Codex
- **Written with:** Codex
- **Branch / PR:** `main` (local commit)
- **Area:** Repository documentation

## Summary

The README introduces Atelier as an Arctic Express Hackathon Main Track entry built by content creators with a combined following of over 700,000. It explains where the team used Keenable, Creem, and Boat and gives readers a quick tour of the product, stack, and team responsibilities.

## Why

Judges and new contributors need to understand the product and sponsor integrations before reading setup details. The previous README used the earlier Creator Studio name and predated several features.

## What changed

- Updated the README header with the entry track, creator background, and a link to each sponsor integration.
- Added a feature overview and concise tables for the tech stack and team ownership. Kept the quickstart and linked to the existing guides for provider setup and Claude integration.
- On 2026-12-04, added the public Vercel link and the supplied Studio screenshot near the top. Updated the overview for multi-clip Studio edits, Creem checkout, and the Boat connector workflow.

## How to run and test

`npm run typecheck` and `git diff --check` passed for the original overview. For the 2026-12-04 refresh, the Vercel homepage returned HTTP 200 and the screenshot and repository links were checked. Live editing and checkout were outside the scope of the refresh.

## Setup outside the repo

None.

## Decisions and trade-offs

The README uses the current Atelier name and describes the default demo separately from live provider setup. Sponsor descriptions link to the implementation so judges can find the code directly.

## Open issues and next steps

None for this documentation update.

## Notes for the next agent

Use the feature and setup docs indexed here when refreshing the README. The Studio can submit multiple ordered clips to Boat. The production Claude connector starts from one source clip, and the mock connector demonstrates custom edit plans. The README screenshot lives at `docs/assets/atelier-studio.png`.
