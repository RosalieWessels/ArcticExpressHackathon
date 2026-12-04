# Atelier

**Arctic Express Hackathon · Main Track entry**

**Built by content creators with a combined following of over 700,000.**

Atelier is a short-form video production studio. Find your next story, bring your own footage and style references, and turn an editing brief into a reel you can preview, download, and revise. The web studio and the Claude connector share your projects, media, and credit balance.

## How we used the sponsors’ tools

- **Keenable** powers source research, niche trend watches in **Ideas**, Instagram peer analysis in **Content gaps**, and paid-sponsor discovery across Instagram, YouTube and newsletters in **Brand deals**. [Keenable integration](lib/keenable/)
- **Creem** powers credit top-ups in **Account** and style purchases, licensing, and creator revenue splits in the **Style marketplace**. [Creem integration](lib/creem/)
- **Boat** runs the **Editing Studio** jobs on dedicated VMs that transcribe footage, render captions, graphics, and B-roll, and return previews and the finished MP4. [Boat adapter](lib/editing/boat.ts)

## What you can do

| Feature | What it does |
| --- | --- |
| **Projects and creative profiles** | Organize reels into projects and save reusable profiles with your editing preferences. Start from scratch, a headline, or a content-gap idea. |
| **Ideas and research** | Find sources for a brief, search for recent stories, and follow niches with saved watches. Choose from web news, research, Instagram, TikTok, X, and YouTube Shorts. Turn a story into a project with a starter brief and sources. |
| **Content gaps** | Enter an Instagram handle to map its topics against similar creators, see gaps backed by peer reels, and start a project from a suggested hook. |
| **Brand deals** | Find brands that repeatedly pay for sponsorships in your niche: Keenable finds paid placements on Instagram, YouTube and newsletters, plus each brand's sponsor-database track record and public contact route. Only paid sponsorships count. Each lead has the proof, why it fits, two reel ideas and a pitch email. Track outreach status and notes, and start a project from an idea. |
| **Content and style libraries** | Reuse clips and B-roll across projects. Upload references or import public Instagram, TikTok, and YouTube links. Keep references on a project or save them to your account so future edits can match them. |
| **Editing Studio** | Drop in footage, B-roll, images, and references, then write direction and click **Start edit**. Follow job progress and live preview frames, then play, download, or revise the exported MP4. |
| **Video editing** | Boat edits add face-aware captions with active-word highlighting, opening hooks, motion graphics, and optional image or B-roll cutaways. The worker uses reference videos and your brief to guide the styling. |
| **Suggestions** | Get measured suggestions for a video’s hook, pacing, captions, sound, framing, and length, each with a timestamp, the evidence, and a fix. Tick the fixes Atelier can make and apply them as one revision; the rest come as exact steps, like where to trim. |
| **Credits and style marketplace** | See your balance and activity, buy credit packs, license another creator’s style, or publish your own and track earnings. Creem test mode supports checkout, style licenses, and author revenue splits. |
| **Claude connector** | Use MCP to manage projects and uploads, research stories, content gaps and brand deals, analyze footage and references, save a style profile, and request edits, previews, and revisions within a credit budget. |

## Run locally

Use Node.js 22 or later.

```sh
npm ci
npm run dev
```

Open the [dashboard](http://localhost:3000/dashboard), select **Arctic field notes**, enter editing direction, and click **Start edit**. Follow progress in the Studio, then play the sample result or queue a revision. You can also create a project and upload an MP4, WebM, or MOV.

The default demo runs without provider credentials or FFmpeg. It uses one demo identity, starts with 500 credits, and charges 5 per edit or revision. The mock editor returns a four-second sample MP4 and mock media analysis. In-memory projects, uploads, and billing records reset when the app restarts. The per-file upload limit is 256 MiB in the demo and 2 GiB with Firebase Storage.

Use [`.env.example`](.env.example) as the template for `.env.local`. The dev and start commands bind to loopback. If you change ports, set `APP_BASE_URL` to the address the worker can reach.

## Tech stack

| Layer | Tools |
| --- | --- |
| **Web app and API** | Next.js App Router and Route Handlers, React, TypeScript, Zod |
| **UI** | Tailwind CSS, shadcn/ui, Radix UI, Motion, Lucide |
| **Identity and data** | Firebase Auth, Firestore, Firebase Storage with expiring media URLs, and an in-memory demo backend |
| **Editing and rendering** | Boat VMs, Anthropic’s Claude API, FFmpeg and FFprobe, Faster-Whisper, OpenCV, HyperFrames |
| **Research and commerce** | Keenable search and monitors, Creem test checkout, credit wallets, licensing, and revenue splits |
| **Agent integration** | Model Context Protocol SDK over Streamable HTTP at `/api/mcp` |

The dashboard and MCP server call shared services in [`lib/`](lib/). For edits, the app resolves input media and reserves credits, then dispatches a job to the mock or Boat worker. The worker reports progress through authenticated callbacks and uploads the result before the app publishes a version. The app restores reserved credits on failure. [Shared types](types/index.ts) · [Input validation](lib/schemas.ts) · [API routes](app/api/)

## Division of work

| Teammate | Owns | Start here |
| --- | --- | --- |
| **Rosalie** | Boat provisioning and cleanup, Claude editing and worker skills, reference analysis, transcription, caption and graphics rendering, and worker media transfer and callbacks. | [Editing adapters](lib/editing/) · [Worker](worker/) · [Worker CLI](scripts/edit-boat.ts) |
| **Oljen** | Firebase Auth, Firestore, project ownership and state, signed Storage URLs, upload and job APIs, progress, and persistent results. | [Firebase](lib/firebase/) · [Storage](lib/storage/) · [Projects](lib/projects/) · [Jobs](lib/jobs/) |
| **Sangeeths** | Keenable research, trend radar, and content gaps. Creem payments, credit balances and budgets, marketplace licensing and splits, and MCP tools. | [Keenable](lib/keenable/) · [Creem](lib/creem/) · [MCP](lib/mcp/) |
| **Christian** | Atelier branding, onboarding, dashboard, library and Studio UI, uploads, edit direction, progress, playback and revisions, and creator testing. | [App pages](app/) · [Components](components/) · [Styles](app/globals.css) |

## Connect Claude

For local Claude Code, register the Streamable HTTP endpoint:

```sh
claude mcp add --transport http atelier http://localhost:3000/api/mcp
```

For a remote connector, use a public HTTPS deployment or tunnel and set `APP_BASE_URL` to that URL and `CONNECTOR_KEY_REQUIRED=true`. Open **Account → Connect Claude** to generate a personal key and copy the setup instructions. The server accepts the key in the `x-api-key` header. Regenerating it revokes the previous key. Use MCP tool discovery or the `create_reel` prompt to explore the workflow. [Connector setup](docs/2026-12-03-mcp-connector-keys.md) · [MCP tool definitions](lib/mcp/index.ts)

Claude can analyze footage for shots, pacing, transcript, loudness, and contact sheets, then save what it learns as a style profile. The custom `EditPlan` workflow is available as a mock demonstration. Boat renders the Studio timeline with optional B-roll and image overlays. [Media analysis and style learning](docs/2026-12-03-agent-mcp-tools.md) · [Studio image overlays](docs/2026-12-04-studio-image-overlays.md)

## Enable live integrations

| Integration | Setup |
| --- | --- |
| **Firebase** | Set `DATA_MODE=firebase`, `AUTH_MODE=firebase`, and `NEXT_PUBLIC_AUTH_MODE=firebase`. Configure the Firebase web app, Admin credentials, and Storage CORS. [Firebase setup](docs/2026-12-03-firebase-backend.md) |
| **Boat** | Set `EDITOR_MODE=boat` and `BOAT_API_KEY`. Set `ANTHROPIC_API_KEY` for prompt- or reference-driven edits. Use a public HTTPS app URL or Boat’s reverse SSH tunnel for local callbacks. [Studio edit submission](docs/2026-12-03-manual-studio-edits.md) · [Local Boat tunnel](docs/2026-12-03-boat-pictures-and-tunnel.md) |
| **Keenable** | Set `KEENABLE_API_KEY` for live source research, content-gap analysis, brand deals, and trend searches and watches. Brand deals also uses `ANTHROPIC_API_KEY` to read the niche, name brands and write pitches; without it, it falls back to patterns and templates. [Trend radar](docs/2026-12-03-keenable-trend-radar.md) · [Content gaps](docs/2026-12-03-content-gaps.md) · [Brand deals](docs/2026-12-04-brand-deals.md) |
| **Creem** | Set a test-mode `CREEM_API_KEY` and run `npm run creem:setup` to create the credit packs and demo discount. The app can confirm pending checkouts through the API or a configured webhook. [Payments setup](docs/2026-12-03-creem-payments.md) · [Wallet and marketplace](docs/2026-12-03-creem-wallet-and-style-marketplace.md) |
| **Reference imports** | Live Firebase deployments dispatch social links to Boat. The worker downloads the file and analyzes Style Library references for reuse. Local memory mode uses `yt-dlp` on the app server. [Reference analysis setup](docs/2026-12-04-library-analysis.md) |

## Development

```sh
npm run typecheck
npm run build
npm start
```

Run the mock worker independently with `npm run edit:mock`. It emits JSON progress and result events. To use signed uploads and authenticated callbacks, supply a job envelope with `npm run edit:mock -- /path/to/job.json`. Keep job envelopes out of Git because they carry credentials.

With FFmpeg and FFprobe installed, you can render a baseline locally. The Boat CLI uses `BOAT_API_KEY` from `.env.local` and creates and cleans up its own VM.

```sh
mkdir -p worker/renders
npm run edit:local -- public/demo/sample.mp4 worker/renders/local-baseline.mp4
npm run edit:boat -- public/demo/sample.mp4 worker/renders/boat-baseline.mp4
```

The Boat CLI also supports `--animate` for a motion preset, or `--claude --from-env SOURCE_URL_VAR` for a Claude-directed opening from an HTTPS source. Add `--reference-env REFERENCE_URL_VAR` to match a reference video. See the [worker CLI source](scripts/edit-boat.ts) and [editing rules](worker/skills/reel-editing.md).

Before committing, run `npm run typecheck`, add or update the context doc using the [template](docs/_TEMPLATE.md), and list it in the [docs index](docs/README.md). The pre-commit hook checks for the doc. Use a feature branch and open a pull request into `main`. [Repository working rules](AGENTS.md)
