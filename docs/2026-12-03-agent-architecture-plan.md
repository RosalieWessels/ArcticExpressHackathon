# Agent architecture plan: from Instagram style to edited reel

- **Date:** 2026-12-03
- **Author:** Sangeeths
- **Written with:** Claude Code
- **Branch / PR:** plan only, no code yet. Shipped with the `feature/creem-payments` follow-up PR.
- **Area:** `lib/mcp`, `worker/`, `lib/editing`, `types`, dashboard, new `lib/instagram`

## Summary

Creator Studio becomes one editing pipeline that two different "brains" can drive. In **connector mode**, the creator adds our MCP server to their own Claude (Free, Pro, Max, Team). Claude analyzes their Instagram style and writes an edit plan on *their* plan, and we only render it. In **autonomous mode**, the dashboard's Edit button runs the Claude Agent SDK inside a Boat VM on our API key and writes the same edit plan itself. Both modes share one `EditPlan` contract, one renderer and one credit system (Creem).

## Why

The product idea is: paste your Instagram, Claude learns your style, Claude edits your footage in that style. Two hard constraints shape it:

1. **"Use your own Claude subscription" is only allowed through MCP.** Anthropic does not let third-party products offer claude.ai login or subscription rate limits, including agents built on the Agent SDK, unless Anthropic has approved it ([Agent SDK overview](https://code.claude.com/docs/en/agent-sdk/overview)). So we cannot run *their* subscription inside *our* VM. What is allowed is the reverse: the creator connects our remote MCP server as a custom connector in Claude ([custom connectors](https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors-using-remote-mcp)). Their Claude does the thinking on their plan and calls our tools. That makes the MCP server the center of the product, not a side feature.
2. **Video work needs a real machine.** FFmpeg, Faster-Whisper and HyperFrames run in the Boat VM. Claude in claude.ai cannot render video or upload large files, so every heavy step is a tool that starts a job and returns immediately.

## Architecture

```
                 ┌────────────────────── Brain A: connector mode ──────────────────────┐
 Creator's Claude│ claude.ai / Desktop / Claude Code, on the creator's own plan         │
 (their plan)    │ thinks: style analysis, edit plan, self-review, revisions            │
                 └───────────────┬─────────────────────────────────────────────────────┘
                                 │ MCP (Streamable HTTP, HTTPS :443, x-api-key per user)
                                 ▼
 ┌──────────────────────── Next.js app (Vercel or tunnel) ────────────────────────┐
 │ /api/mcp  ──┐                                                                  │
 │ dashboard ──┼─► application services: projects · jobs · storage · creem ·     │
 │             │    keenable · instagram (new) · plans (new)                     │
 └─────────────┴───────────────┬──────────────────────────────────────────────────┘
                               │ EditJob envelope (signed URLs, callback token)
                               ▼
 ┌──────────────────────────── Boat VM, one per job ──────────────────────────────┐
 │ worker/run.ts  orchestrator: download → stages → callbacks → upload            │
 │   1 analyze   ffprobe, scene cuts, loudness, Faster-Whisper, contact sheet     │  no LLM
 │   2 plan      Brain B: Claude Agent SDK on our API key  (autonomous mode only) │  LLM
 │   3 validate  zod EditPlan, budget check                                       │  no LLM
 │   4 render    HyperFrames / FFmpeg → MP4 → ffprobe verify                      │  no LLM
 │   5 preview   keyframes for review                                             │  no LLM
 └────────────────────────────────────────────────────────────────────────────────┘
```

**The key design choice:** the LLM never touches video directly. It reads analysis JSON and contact sheets, and writes an `EditPlan` (a JSON timeline). The renderer is deterministic. This gives us:

- Connector mode costs us only compute, so we can charge fewer credits than autonomous mode.
- A revision means "change the plan and render again", which is cheap and predictable.
- One contract both brains write, so we test the renderer once.
- The plan is readable in the dashboard, so the creator sees *why* the cut looks the way it does.

## The contracts

### `EditPlan` (new, `types/index.ts` + zod in `lib/schemas.ts`)

```ts
interface EditPlan {
  version: 1;
  aspect: "9:16" | "1:1" | "16:9";
  targetSeconds?: number;
  clips: {                       // in timeline order
    assetId: string;
    in: number; out: number;     // seconds in the source
    speed?: number;              // 0.5–2
    reframe?: "center" | "face"; // crop strategy for 9:16
  }[];
  captions?: { style: "word-pop" | "line" | "none"; position: "top" | "center" | "lower"; font?: string; color?: string };
  overlays?: { text: string; start: number; end: number; style: "hook" | "label" | "cta" }[];
  transitions?: { afterClip: number; type: "cut" | "crossfade" | "zoom" | "whip"; seconds: number }[];
  audio?: { musicAssetId?: string; musicGainDb?: number; duckUnderSpeech?: boolean; loudnessLufs?: number };
  look?: { preset: string };     // named grade, e.g. "warm-film", "clean-bright"
}
```

### `StyleFingerprint` (new, stored on `CreativeProfile.style`)

Numbers the analysis measures plus words Claude writes:

```ts
interface StyleFingerprint {
  sourceAssetIds: string[];
  avgShotSeconds: number; cutsPerMinute: number; hookSeconds: number;
  typicalLengthSeconds: number; aspect: string;
  captionStyle: string; textDensity: "none" | "light" | "heavy";
  musicEnergy: "calm" | "medium" | "high"; palette: string[];
  notes: string;                 // Claude's description: tone, structure, signature moves
}
```

This plugs into what already exists: `CreativeProfile` and `StyleListing` (styles sold through Creem splits). A creator's style learned from their Instagram account becomes a style they can sell in the marketplace.

### `EditJob` changes

Add `mode: "analyze" | "autonomous" | "render"` and `plan?: EditPlan`. The rest of the envelope (signed URLs, callback token, statuses) stays as it is.

## MCP server: tools to add

Existing tools stay. New tools, in the order Claude uses them:

| Tool | What it does | Returns |
| --- | --- | --- |
| `connect_instagram` | Starts Instagram login for the creator | A link for the user to click |
| `import_instagram_posts {limit}` | Imports the creator's recent reels as `reference` assets | Asset IDs |
| `get_upload_link {projectId}` | A dashboard page where the user drops footage | URL (claude.ai cannot upload video bytes itself) |
| `import_media_from_url {projectId, url}` | Imports footage from a direct file link | Asset ID |
| `analyze_media {assetIds}` | Starts an `analyze` job in the VM | Job ID |
| `get_analysis {assetId}` | Shot list, pacing, transcript, loudness | JSON plus a contact-sheet **image** so Claude can see the style |
| `save_style_profile {name, traits, style}` | Stores the `StyleFingerprint` | Profile ID |
| `render_edit_plan {projectId, plan, maxCredits}` | Validates and renders an `EditPlan` | Job ID |
| `get_preview_frames {jobId}` | Keyframes from the rendered output | Images, for Claude's self-review |
| `edit_video` (exists) | Autonomous mode: Claude runs in the VM and writes the plan | Job ID |

Also add an MCP **prompt** `create_reel` that walks Claude through the steps (import → analyze → style → plan → render → review). It keeps the flow consistent across claude.ai, Desktop and Claude Code.

Rules for every tool: return in a few seconds, start jobs and poll for anything slow (as `edit_video` does today), and keep the 402 → `request_credits` → Creem checkout loop.

## Auth

- **What exists now:** Oljen's backend (`lib/firebase/index.ts`) has `requireUser` verify `Authorization: Bearer <Firebase ID token>` when `AUTH_MODE=firebase`, and return the demo user when `AUTH_MODE=demo`. A Claude connector can't use Firebase ID tokens: they expire after an hour, and claude.ai has no way to refresh them.
- **Hackathon:** each user gets a personal connector key on a dashboard page, "Connect Claude". Claude sends it as the `x-api-key` header (custom connectors support fixed header credentials with "No sign in"). Store only a hash, for example in `users/{uid}.connectorKeyHashes` in Firestore. `requireUser` checks `x-api-key` first and falls back to the Firebase ID token. Only `/api/mcp` should accept the key.
- **After the hackathon:** OAuth 2.1 in front of Firebase Auth, so the connector shows "Sign in" and there is nothing to copy.
- **Reachability:** claude.ai connects from Anthropic's cloud, so `/api/mcp` must be public HTTPS on port 443 (deploy, or a Cloudflare tunnel for the demo). Claude Code can use `http://localhost:3000/api/mcp` directly.

## Instagram

Use Instagram's official API with Instagram Login for the creator's **own** Business or Creator account. It returns their posts and media URLs. During the hackathon, the Meta app can stay in development mode with our test accounts added as testers. Do not scrape or download other people's reels: that breaks Instagram's terms and copies their content. *(Update, Oljen: for the hackathon demo the style library does download public reels by link; see `2026-12-03-reference-links.md`.)* For an outside style reference, the creator uploads a file they have rights to. Store Instagram tokens server-side only.

## Brain B: the agent in the VM

`worker/agent/` runs the Claude Agent SDK (TypeScript) with:

- `cwd` set to the job workspace, holding `analysis.json`, transcripts, contact sheets, the brief, the style profile and Keenable research.
- An allowlist of tools: Read, Write, Glob, plus an in-process MCP server with `write_edit_plan` (zod-validated), `render_preview` (low-resolution render) and `inspect_frames`. Bash is off, or limited to `ffprobe`.
- Skills from `worker/skills/`: reference analysis, hook writing, cut planning, captions, audio and a quality checklist. Both brains share these, and the `create_reel` MCP prompt summarizes them.
- A budget: `maxTurns` and a token cap derived from `maxCredits`.

The orchestrator (`worker/run.ts`), not the agent, holds the signed URLs and callback token, as `worker/agent/README.md` already requires. The Anthropic API key reaches the VM as an environment variable for the hackathon. Later, route the agent through a backend proxy with a job-scoped token so the VM never sees the real key.

## Credits (Creem)

| Job | Credits | Why |
| --- | --- | --- |
| Analyze up to 10 reels | 1 | VM compute only |
| Render an `EditPlan` (connector mode) | 2 | VM compute only; the creator's Claude did the thinking |
| Autonomous edit or revision | 5 (today's price) | VM plus our Claude tokens |

Change `lib/creem/catalog.ts` to price by job mode instead of one flat edit cost.

## Who builds what

| Owner | Work |
| --- | --- |
| Rosalie | `worker/run.ts` orchestrator, analyze stage (ffprobe, scene cuts, Faster-Whisper, contact sheet), renderer from `EditPlan`, Agent SDK in `worker/agent/`, skills |
| Oljen | `EditPlan` and `StyleFingerprint` types and schemas, `EditJob.mode`, job records per mode, storage for contact sheets and previews, the connector key check in `requireUser` (beside the Firebase ID token) |
| Sangeeths | New MCP tools and the `create_reel` prompt, connector key auth on `/api/mcp`, per-mode credit pricing, Instagram import (`lib/instagram`, new area) |
| Christian | "Connect Claude" page (key plus setup steps), "Connect Instagram" button, upload-link page, style profile view, showing the `EditPlan` next to the video preview |

## Order of work (demo first)

The submission deadline is **18:00 EET today, December 3**. Build in this order and stop wherever time runs out. Each step leaves a demo that works.

1. **Contracts (30 min, Oljen):** `EditPlan`, `StyleFingerprint` and `EditJob.mode` in `types` and `lib/schemas.ts`. This unblocks everyone.
2. **MCP tools against the mock worker (Sangeeths):** `analyze_media`, `get_analysis` (mock JSON plus a real contact-sheet image from `public/demo/sample.mp4`), `save_style_profile` and `render_edit_plan`. The mock returns the sample MP4. The full Claude conversation now works end to end.
3. **Public URL plus connector key (Sangeeths, Christian):** deploy or tunnel, add the "Connect Claude" page and connect from claude.ai.
4. **Real render from an `EditPlan` (Rosalie):** FFmpeg trim, concat, 9:16 crop and burned captions is enough. HyperFrames comes next.
5. **Real analysis (Rosalie):** scene cuts, contact sheet, Faster-Whisper.
6. **Instagram import (Sangeeths):** if the Meta app setup blocks us, use uploaded reels for the demo and show Instagram as next.
7. **Autonomous mode with the Agent SDK in Boat (Rosalie):** the dashboard Edit button.

**Two-minute demo story:** In Claude, on the creator's own plan: "Make a reel from my new footage in my Instagram style." Claude imports the reels and analyzes them, shows the style fingerprint, writes the plan and renders it. The balance runs out, Claude returns a Creem checkout link, and the user pays with the test card. Claude renders, looks at the preview frames, tightens the hook and delivers the video link. Add `research_topic` to a scripted segment to show Keenable. This covers both sponsors in one flow.

## How to run and test

Plan only, nothing built yet. When step 2 lands: `npm run dev`, then `claude mcp add --transport http creator-studio http://localhost:3000/api/mcp` and run the `create_reel` prompt in Claude Code. Test claude.ai through the public URL after step 3.

## Setup outside the repo

- Public HTTPS URL for `/api/mcp` (Vercel or Cloudflare tunnel).
- Meta developer app with Instagram Login, our accounts as testers. Variable names: `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET`, `INSTAGRAM_REDIRECT_URI` (Sangeeths creates the app).
- `ANTHROPIC_API_KEY` for autonomous mode in the Boat VM (ask Rosalie).
- Boat project and image with Node 22, FFmpeg, Python and Faster-Whisper (Rosalie).

## Decisions and trade-offs

- **MCP connector over "log in with Claude" in our app:** the only allowed way to use the creator's own plan. Autonomous mode stays on our API key, paid for with credits.
- **LLM writes a plan, code renders it:** cheaper, testable and reviewable. Rejected: letting the agent run FFmpeg freely in the VM (hard to budget, hard to debug, harder to secure).
- **Boat plus Agent SDK for autonomous mode,** as the README already plans. Anthropic Managed Agents with a self-hosted sandbox is a later option if we stop wanting to run the agent loop ourselves.
- **Own Instagram account only, through the official API.** Other people's reels come in as uploads the creator has rights to.

## Open issues and next steps

- Confirm claude.ai shows image content from tool results (contact sheets and preview frames). If it doesn't, return signed image URLs.
- OAuth for the connector, replacing pasted keys.
- Backend proxy for the VM's Anthropic calls with job-scoped tokens.
- Firestore for jobs, plans, styles and balances (V0 is in memory).
- A recovery policy for lost VMs, already listed in the README.

## Notes for the next agent

- Keep MCP tools fast and asynchronous. Anything over a few seconds starts a job.
- `EditPlan` is the contract between both brains and the renderer. Version it, and never let either brain bypass zod validation.
- Never put signed URLs, callback tokens or Instagram tokens inside the agent's workspace or prompt.
- The MCP route rejects foreign `Origin` headers. Server-to-server calls from claude.ai send none, so they pass.
