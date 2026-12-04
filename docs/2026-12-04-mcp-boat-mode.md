# MCP offers only the tools Boat can run

- **Date:** 2026-12-04
- **Author:** Sangeeths
- **Written with:** Claude Code
- **Branch / PR:** `fix/mcp-boat-mode`
- **Area:** `lib/mcp`, one message in `lib/analysis`

## Summary

With `EDITOR_MODE=boat` (production), the MCP server no longer registers `analyze_media`, `render_edit_plan` or `get_preview_frames`, and the `create_reel` prompt now walks Claude through `edit_video` → `get_job_status` → `suggest_improvements` → `revise_video` → `get_video`. In mock mode, the tools and the prompt are the same as before.

## Why

A test of the production connector (atelier-chi-gules.vercel.app, 2026-12-04) found that the `create_reel` prompt depended on three tools that cannot work on Boat:

- `render_edit_plan`: `startBoatEditingJob` throws "Boat cannot render a custom EditPlan yet." `submitEdit` charged 2 credits, returned them, and the agent only saw "Could not dispatch the editing job." (503).
- `analyze_media`: 501 "Real media analysis runs in the Boat worker, which is not wired yet."
- `get_preview_frames`: 501, same reason.

So the flow that **Account → Connect Claude** recommends ("run the `create_reel` prompt") failed at step 3 for every creator.

## What changed

- `lib/mcp/index.ts`
  - `planRenders = editorMode() === "mock"`. The three tools above are registered only when it is true.
  - `create_reel` now has two variants: the EditPlan steps (mock) and the steps for the editor that plans the cut itself (Boat). The Boat steps tell Claude to pass `sourceAssetId`, poll every 15 s, and review with `suggest_improvements`.
  - The descriptions of `edit_video`, `estimate_cost`, `get_analysis` and `start_project_from_trend` no longer mention the hidden tools on Boat. `edit_video` now says that `sourceAssetId` is required when the project has more than one clip, and how `useStyleLibrary` works. During the production test, Claude only found this out from the "Choose one clip to edit." error.
  - `get_preview_frames` lost its Boat check, because the tool is only registered in mock mode.
- `lib/analysis/index.ts` (cross-area, message only): on Boat, `getAnalysis` no longer says "Call analyze_media first". It says that Atelier measures each version it renders, and asks for a completed job ID. Boat jobs save that measurement in `lib/jobs` when they complete.

## How to run and test

- `npm run typecheck` passes.
- I started an in-memory MCP client against `createMcpServer` with `EDITOR_MODE=mock DATA_MODE=memory` and `EDITOR_MODE=boat DATA_MODE=memory`:
  - mock: 39 tools, including the three plan-only tools. The prompt names `analyze_media`, `render_edit_plan` and `get_preview_frames`.
  - boat: 36 tools, none of the three. The prompt names `edit_video` and none of the hidden tools. No other tool description mentions `render_edit_plan`.
- Not verified: a full `create_reel` run in claude.ai against a deployment of this branch. After it deploys, run the prompt once with a project that has a single clip.

## Setup outside the repo

None.

## Decisions and trade-offs

- I hid the tools rather than leaving them registered with a clear "not on Boat" error. Claude plans from the tool list, so tools that always fail send it down dead ends and, for `render_edit_plan`, charged and refunded credits on every attempt.
- `get_analysis` stays registered on Boat, because Boat stores a real measurement for every completed version (`source: "worker"`) and suggestions use it.
- `estimate_cost` keeps all four `kind` values so existing callers don't break. Only the description changes on Boat.

## Open issues and next steps

- Rendering a creator's own EditPlan on Boat needs worker support (`lib/editing/boat.ts`, `worker/`). That belongs to the Boat and worker owners. Once it exists, set `planRenders` from that capability instead of from mock mode.
- In the same production test, autonomous edits failed twice ("The Boat editor could not finish this edit.") in a project with two references, one of them a 10-minute 4K YouTube video. The same edit worked in a project without project references. The agent gets no reason. This needs a look in the Vercel or Boat logs.
- There is no MCP tool to remove a style reference from the library.

## Notes for the next agent

- `editorMode()` defaults to `boat` unless mock mode is on, so production gets the Boat tool set.
- Keep the two `create_reel` variants in step with the tools they name. A quick check is to list tools and get the prompt over an in-memory MCP client in both modes.
