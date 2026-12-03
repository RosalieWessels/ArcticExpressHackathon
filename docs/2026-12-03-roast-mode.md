# Roast mode: a funny, honest review of a video, with a fix for every line

- **Date:** 2026-12-03
- **Author:** Sangeeths
- **Written with:** Claude Code
- **Branch / PR:** `feature/roast-mode`
- **Area:** `lib/roast` (new), `lib/mcp`, `lib/creem` (cost), `lib/schemas`, `types`, `app/api/roast`, `lib/analysis` (one export)

## Summary

Creators can ask for a roast of any video they own: a finished version, raw footage or a style reference. The roast is grounded in the video's measurements (hook, pacing, framing, loudness, length, opening line). Every line has a timestamp, the evidence it rests on and a fix, plus a 1–10 score, one genuine compliment, `fixInstructions` ready to pass to a revision, and a `voiceover` script for text-to-speech. It is available as the MCP tool `roast_video` and as `POST /api/roast`. The dashboard UI is not built yet.

## Why

Creators love being roasted, and a roast that ends in **Fix it** is a reason to make a revision, so it sells credits too. The analysis we already have (shots, cuts per minute, loudness, transcript, contact sheet) gives the roast real numbers to quote. That makes it believable and useful, not just random insults.

## What changed

- `lib/roast/index.ts`: `roastVideo(user, { assetId, heat })`.
  - Checks ownership and readiness. If the video has no analysis it starts one (one analyze credit) and waits up to 15 s for it. If it is still running, it returns 409 asking to try again.
  - Reads the project's saved style profile, when there is one, so the roast can say "your own style opens in 1.2 s".
  - **With `ANTHROPIC_API_KEY`:** Claude (`claude-opus-5-5`, effort medium, structured output through the official SDK, server-side refusal fallback `fallbacks: "default"`) writes the roast. This costs 1 credit, which is returned if the call fails or Claude declines.
  - **Without a key:** a template roast built from the same numbers, free, `source: "mock"`.
  - `tidy()` keeps either result within the contract: score 1–10, at most 6 lines, times inside the video, text lengths capped.
- `types/index.ts`: `Roast`, `RoastLine`, `roastHeats` (`mild`, `medium`, `extra-crispy`), `roastTargets`.
- `lib/schemas.ts`: `roastInput` (`assetId`, `heat` with default `medium`).
- `lib/creem/catalog.ts`, `lib/creem/credits.ts`: `roastCredits = 1`, `estimateCost("roast")`, and `jobCosts.roast`.
- `lib/mcp/index.ts`: the `roast_video` tool; `estimate_cost` accepts `"roast"`.
- `app/api/roast/route.ts`: `POST /api/roast` `{"assetId","heat?"}` returns a `Roast`.
- `lib/analysis/index.ts`: `ownedAsset` is now exported so the roast reuses the same ownership check.
- `package.json`: adds `@anthropic-ai/sdk`.

## How to run and test

Run `npm run typecheck`: it passes.

A throwaway script ran the real `roastVideo` and the real MCP server through the MCP SDK's in-memory client. It used the memory store, mock analysis, no Creem key and no Anthropic key. All 15 checks passed:

- all three heat levels on a rendered 4 s sample, and a medium roast of an 80 s raw take (which gets hook, pacing, framing, audio and length lines)
- template roasts are free, and the analyze credit is charged only once
- 404 for an unknown video and for another creator's video, 409 for an unfinished upload
- `roast_video` is listed with the right schema, works with the default heat, and rejects an unknown heat
- `estimate_cost` returns 1 credit for `"roast"`

The route was also called over HTTP on a local dev server (demo auth, in-memory store, Creem **test** wallet):

- All three heat levels returned 200 with the full `Roast`. With no heat given, it defaulted to medium.
- Errors: an unknown heat, a missing `assetId` and a body that is not JSON returned 400; an unknown video returned 404; GET returned 405.
- The first roast of the demo footage started its analysis and charged exactly 1 credit through the Creem test wallet (balance 29 → 28, ledger entry "Analysis of 1 video"). Template roasts charged nothing.
- The first call took 4.3 s (route compile plus analysis). Repeat calls took milliseconds.

To try it locally:

- **Over HTTP:** `curl -X POST localhost:3000/api/roast -H 'content-type: application/json' -d '{"assetId":"<completed job ID>","heat":"extra-crispy"}'`
- **From Claude:** connect the MCP server and ask "roast my last edit, extra crispy".

**Not verified:**

- **The Claude path.** No `ANTHROPIC_API_KEY` was available, so the Claude prompt, structured output, refusal fallback and the 1-credit charge and refund have not run against the API. Run one real roast with a key before the demo.
- **`roast_video` over HTTP MCP.** The dev server requires a connector key, and creating one revokes the creator's existing key, so the tool was tested only through the in-memory MCP client.
- **Roasting a rendered version over HTTP.** That server had no finished versions, so the HTTP test roasted the demo footage. A version is the same kind of video asset, and roasting one passed in the service test.

## Setup outside the repo

`ANTHROPIC_API_KEY` (already in `.env.example`) turns on Claude roasts. Without it, roasts come from templates. No other setup.

## Decisions and trade-offs

- **Roast the edit, never the person.** The system prompt forbids comments on looks, body, voice, accent, identity and so on. Every line must cite a measurement in `evidence`. Templates only ever talk about numbers. This keeps it funny rather than mean, and safe to demo.
- **Input is an asset ID, not a job ID.** A version's output asset has its job's ID, so `roast_video` takes a job ID directly. It also takes footage and references, so a creator can roast raw takes or a reel they admire.
- **Templates without a key.** This keeps the no-credentials demo working and gives a free baseline. Templates are labelled `source: "mock"`, the same way analysis labels demo numbers.
- **Charging.** 1 credit only when Claude writes the roast. It is returned on failure, mirroring how failed edits restore credits.
- **Not stored.** Roasts are returned, not persisted. A roast history would need a store method in both memory and Firestore (Oljen's area).
- **Synchronous.** The request waits for Claude and, when needed, for a mock analysis, instead of being a background job. Simple for a hackathon. With real Boat analysis, the 15 s wait will usually return 409, and the UI should retry.

## Open issues and next steps

- **UI (Christian):** a 🔥 button with a heat dial on each version card. Show `roasts` as cards on the timeline using `at`, and play `voiceover` with the browser's `speechSynthesis`. A **Fix it** button calls `POST /api/jobs` with `revisionOf: <jobId>` and `instructions: roast.fixInstructions`.
- **Next steps:**
  - Run the Claude path with a key and tune the prompt on real videos.
  - A "Roast Cut" render: the roast lines as timed overlays and a TTS voice on the creator's own clip, for sharing.
  - Roast the topic against the trend radar ("this trend peaked 19 days ago").
- `startAnalysis` throws 501 when `EDITOR_MODE` is not mock, so roasts need mock mode until the Boat worker analysis lands.
- Credits returned for a failed roast show the generic restore description, "Credits returned for a failed edit".

## Notes for the next agent

- Captions are not measured by the analysis, so templates never roast captions. Claude may only roast them when they are visible on the contact sheet.
- Mock analysis treats output videos like raw footage (1920×1080, long shots), so demo roasts always mention landscape framing and slow pacing.
- The Claude call uses `client.beta.messages.parse` with `betaZodOutputFormat`. With `fallbacks: "default"`, a refused request is retried on another model by the API. If the final answer is still a refusal, the roast returns 422 and the credit is returned.
