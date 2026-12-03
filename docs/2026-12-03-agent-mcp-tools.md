# Connector-mode MCP tools: analyze, learn a style, render an EditPlan

- **Date:** 2026-12-03
- **Author:** Sangeeths
- **Written with:** Claude Code
- **Branch / PR:** `feature/agent-mcp-tools`
- **Area:** `lib/mcp`, new `lib/analysis`, `lib/jobs`, `lib/creem` (pricing). Cross-area: `types/index.ts`, `lib/schemas.ts` and `lib/projects/store.ts` (Oljen), the `EditJob` envelope (Rosalie)

## Summary

This is step 2 of the [agent architecture plan](2026-12-03-agent-architecture-plan.md). The full "make a reel in my style" conversation now works over MCP against the mock worker. Claude can:

- read a project's videos
- have them analyzed (shots, pacing, transcript, loudness, plus a contact-sheet image it can look at)
- save the style it learned
- write an `EditPlan` and render it for 2 credits
- look at preview frames, then render a revision

A new `create_reel` MCP prompt walks Claude through those steps.

## Why

Creators should be able to use their own Claude plan, through an MCP connector, to do the creative work. Our worker then only renders. That flow needs tools that hand Claude measurements and images, and a contract (`EditPlan`) that Claude writes and the renderer executes. With the tools running against the mock worker, the demo conversation works today, while Rosalie builds the real analysis and renderer behind the same contracts.

## What changed

- **`types/index.ts`:**
  - `EditPlan`: aspect, clips with source in/out times, captions, overlays, transitions, audio and look.
  - `StyleFingerprint`, stored on `CreativeProfile.style`.
  - `MediaAnalysis`.
  - `EditJob` gains `mode` (`autonomous` | `render`), `plan` and `mediaUrls`. `JobRecord` gains `mode` and `plan`.
- **`lib/schemas.ts`:** zod schemas `editPlan` (checks that clips and overlays end after they start, and that transitions sit between two clips), `styleFingerprint`, `saveStyleInput` and `analyzeInput`. The MCP tool schemas use them, so Claude sees the full `EditPlan` shape in `render_edit_plan`.
- **`lib/analysis/index.ts` (new):**
  - `startAnalysis` checks that the assets belong to the project and are ready, skips videos already analyzed (free), charges 1 credit per batch of up to 10, and stores pending records.
  - The mock worker fills them in after 1.5 s with repeatable made-up numbers (`source: "mock"`). Reference videos get reel pacing, raw footage gets long takes.
  - `getAnalysis` checks ownership. `contactSheetImage` returns the bundled contact sheet as base64.
  - Outside `EDITOR_MODE=mock` it returns 501 until the Boat worker exists.
- **`public/demo/contact-sheet.jpg` (new):** 8 frames of `sample.mp4` at 2 fps, tiled 4×2. Made with `ffmpeg -i public/demo/sample.mp4 -vf "fps=2,scale=320:-2,tile=4x2:padding=4:color=black" -frames:v 1 -q:v 4 public/demo/contact-sheet.jpg`.
- **`lib/projects/store.ts`:** `getAnalysis` and `saveAnalysis` in both stores (Firestore: `analyses/{assetId}`).
- **`lib/jobs/index.ts`:**
  - `submitEdit` takes an optional `plan`. With a plan the mode is `render`: every clip and music asset must be a ready video in the project, and clip ends must fit the video's duration (from the asset, or from its analysis).
  - The worker gets a signed URL per asset the plan uses. The price is the render price, and the ledger says "Render of an edit plan".
- **`lib/creem/catalog.ts`, `lib/creem/credits.ts`:**
  - Prices per job: `renderCredits = 2`, `analyzeCredits = 1`, `editCredits = 5`, and `jobCosts`.
  - `estimateCost(kind)`.
  - `spendCredits` takes a ledger description.
- **`lib/mcp/index.ts`:**
  - New tools: `get_project`, `get_upload_link`, `analyze_media`, `get_analysis` (adds an image), `save_style_profile` (optionally sets the project's style), `render_edit_plan`, `get_preview_frames` (adds an image).
  - `estimate_cost` takes `kind`, and the `edit_video` description points to the cheaper render path.
  - New `imageTool` helper, and the `create_reel` prompt.
- **`scripts/edit.ts`:** the sample envelope sets `mode: "autonomous"`.
- **`README.md`:** the tool list, connector mode, and the `EditJob` mode fields.

## How to run and test

- `npm run typecheck` and `npm run build` pass.
- **End-to-end MCP script** (scratchpad, not in the repo) against a production build with memory data, demo auth, mock editor and Creem demo mode. All 27 checks passed:
  - tools, `prompts/list` and `prompts/get`
  - upload of footage and a reference
  - analysis: pending, then ready with an image; re-analysis free
  - style saved and linked to the project; render costs 2
  - four invalid plans rejected: a clip past the end, out before in, an unknown asset, a dangling transition
  - a render above `maxCredits` refused; a render job completes
  - preview refused before completion, then returned with an image; `get_video` returns a URL
  - a revision with `revisionOf`; `edit_video` still costs 5
  - ledger: 40 − 1 − 2 − 2 − 5 = 30
- **With the real Creem test wallet:** an analysis batch debited 1 credit in Creem, and the ledger mirrors it with the Creem transaction ID.
- **To try it yourself:** run `npm run dev`, then `claude mcp add --transport http creator-studio http://localhost:3000/api/mcp`, then in Claude Code run the `create_reel` prompt (for example `/mcp__creator-studio__create_reel`) with a goal.
- **Not tested:**
  - claude.ai (it needs a public URL and connector auth: step 3)
  - whether claude.ai shows tool-result images
  - Firestore mode (no Firebase admin key on this machine)

## Setup outside the repo

None.

## Decisions and trade-offs

- **The plan is checked twice.** zod handles the shape and time order; `submitEdit` checks it against the project's real assets and durations. Claude gets a specific error it can fix ("Clip 0 ends at 71.1s, but footage.mp4 is 66.1s long").
- **Analysis is charged per batch, and a repeat is free,** so Claude can call `analyze_media` whenever it's unsure without wasting the creator's credits.
- **Mock numbers are marked.** `source: "mock"` is in every mock analysis and preview, and tool descriptions explain it, so Claude doesn't present made-up measurements as real.
- **`get_upload_link` instead of uploads from Claude:** claude.ai can't send video bytes to a signed URL, so the user uploads on the project page.
- **Only the bundled contact sheet is returned as an image for now.** When the worker makes real contact sheets, `contactSheetImage` should read them from storage.

## Open issues and next steps

- **Rosalie:**
  - The worker must handle `mode: "render"`: render `plan` with `mediaUrls`.
  - Post real analysis results; this needs a callback or job type for analysis.
  - Write real contact sheets and preview frames.
  - The mock worker ignores the plan and always uploads the sample.
- **Step 3 (Sangeeths, Christian):** a public URL and the connector key on `/api/mcp`, so claude.ai can connect.
- **Oljen:** the new types, schemas and store methods touch your area. `analyses/{assetId}` is a new Firestore collection.
- **Dashboard (Christian):** show `JobRecord.plan` next to the video, and `CreativeProfile.style` on the profile.
- Mock analyses complete with an in-process timer. That's fine locally, but lost if the server restarts mid-analysis; `analyze_media` then re-runs any analysis that failed.

## Notes for the next agent

- `submitEdit(user, { ...input, plan })` is the single entry point for both modes. Don't add a second job path for renders.
- Keep `EditPlan` in `types/index.ts` and `editPlan` in `lib/schemas.ts` in step. `version: 1` lets the worker refuse plans it doesn't understand.
- MCP tools that return images use `imageTool`; the image is base64 JPEG content next to the JSON text.
- The flow test lives outside the repo. Rebuild it from the "How to run and test" list if you change these tools.
