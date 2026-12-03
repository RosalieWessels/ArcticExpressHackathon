# Creator Studio

**Your story. Your style. Your creativity. We handle the production.**

Creator Studio starts with a creator's own footage, editing references, and direction. The hackathon V0 provides a local workflow for research, production credits, asynchronous edits, preview, and revisions. The dashboard and MCP endpoint call the same services.

## Run locally

Use Node.js 22 or later and npm.

```sh
npm ci
npm run dev
```

Open [Creator Studio](http://localhost:3000/dashboard). Open **Arctic field notes** and start an edit with its sample footage, or create a project and upload an MP4, WebM, or MOV. Add footage and style references separately. Write editing instructions and optionally attach a script and research results. The mock worker reports progress, uploads a four-second sample, and creates a version you can preview or revise.

The default demo needs no credentials or FFmpeg installation. It uses one demo identity, 500 starting credits, 5 credits per edit or revision, and a 20-credit demo pack. State, uploaded bytes, and billing records live in a single Next.js process and reset on restart. Each upload is capped at 256 MiB in this in-memory demo and 2 GiB with Firebase Storage (`DATA_MODE=firebase`). The built-in scripts bind to loopback for local use. Use `.env.example` as the template for `.env.local` when changing settings. `APP_BASE_URL` must match the address reachable by the mock worker. For example, set it explicitly when changing ports.

```sh
npm run typecheck
npm run build
npm start
npm run edit:mock
```

The last command runs independently of Next.js and emits each progress event and the final result as JSON. Pass a job envelope JSON file with `npm run edit:mock -- /path/to/job.json` to launch the mock with its signed upload URL and authenticated callbacks. Keep envelopes out of Git because they carry credentials. The standalone script uses shell environment variables for dispatch.

## Architecture

- **Next.js App Router** serves the React dashboard, HTTP API, and stateless Streamable HTTP MCP endpoint. Tailwind CSS and shadcn/ui provide the UI foundation.
- **Application services** in `lib/projects`, `lib/jobs`, `lib/storage`, `lib/keenable`, and `lib/creem` own the workflow. Both web and MCP callers resolve the same application user before calling these services.
- **Persistence and storage** can run in memory for the local demo or use Firestore and Firebase Storage. The backend signs expiring input and output URLs for the worker. [Firebase backend setup](docs/2026-12-03-firebase-backend.md)
- **Editing** starts at `lib/editing/index.ts`. The mock runs a background timer against the local server. The Boat adapter dispatches a detached captioned edit with the shared upload and callback contract. Every Claude-directed and portal edit follows the editing rules in `worker/editing-rules.ts` and [`worker/skills/reel-editing.md`](worker/skills/reel-editing.md): face-aware placement, the Instagram safe area, and large captions with the active word highlighted. Use the standalone commands below to test the worker independently of the app.
- **Provider switches** default to mock behavior. `DATA_MODE`, `AUTH_MODE`, and `EDITOR_MODE` can be set independently. For dashboard Boat jobs, use Firebase Storage and a public HTTPS callback. The standalone Boat command works independently of these switches.

## Firebase web client

Put the config from the Firebase console's web app settings into the `NEXT_PUBLIC_FIREBASE_*` variables in `.env.local`. Call `getFirebaseApp()` from `lib/firebase/client.ts` when wiring Firebase Auth or Firestore. It initializes the Web SDK on first use and reuses the same app. The mock workflow uses its local demo identity. See the [Firebase backend setup](docs/2026-12-03-firebase-backend.md) for Admin credentials and server-side ID-token verification. [Firebase web setup](https://firebase.google.com/docs/web/setup)

## Team ownership

| Owner | Starting points | Integration responsibilities |
| --- | --- | --- |
| Rosalie | `lib/editing/`, `worker/`, `scripts/edit.ts` | Boat provisioning and lifecycle, Claude Agent SDK and editing skills, reference analysis, Faster-Whisper, FFmpeg, HyperFrames, media transfer and callbacks |
| Oljen | `lib/firebase/`, `lib/storage/`, `lib/projects/`, `lib/jobs/`, application routes | Firebase Auth and Firestore, ownership and project state, Firebase Storage signing, job dispatch, progress and persistent results |
| Sangeeths | `lib/keenable/`, `lib/creem/`, `lib/mcp/`, sponsor routes | Keenable research and source review, Creem checkout and webhooks, durable production credits and budgets, agent access and paid MCP tools |
| Christian | `app/` pages, `components/`, `app/globals.css` | Branding, dashboard, creator onboarding, uploads, script, job status, video preview and revisions, demo and creator testing |

## Contributing

Every commit includes a context doc in [`docs/`](docs/README.md), so teammates, Claude Code and Codex share the same context. Copy `docs/_TEMPLATE.md` to `docs/YYYY-MM-DD-topic.md`, fill it in, and commit it with your code. A pre-commit hook enforces this; `npm install` turns it on. Agent rules live in [`AGENTS.md`](AGENTS.md), which Codex reads directly and [`CLAUDE.md`](CLAUDE.md) imports for Claude Code.

## Integration contracts

`types/index.ts` defines the shared application and worker types. `lib/schemas.ts` validates HTTP and MCP input. API errors use `{"error":"message"}`.

| Method and path | Purpose |
| --- | --- |
| `GET/POST /api/projects` | List or create projects |
| `GET /api/projects/:projectId` | Read project, media, and job/version metadata |
| `GET/POST /api/profiles` | List or create creative profiles |
| `GET /api/content` | List the content library: every uploaded clip and B-roll across projects, each once |
| `PATCH /api/content/:assetId` | Mark footage as a clip or B-roll `{"role"}` |
| `POST /api/projects/:projectId/clips` | Add content library clips to a project `{"assetIds"}` (also accepted by `POST /api/projects`) |
| `POST /api/uploads` | Issue a signed PUT URL and the required request headers |
| `POST /api/uploads/:assetId/complete` | Confirm the uploaded object and queue the first edit for raw footage when automatic editing is enabled |
| `POST /api/jobs` | Reserve credits and dispatch, returning HTTP 202 with job and execution IDs |
| `GET /api/jobs/:jobId` | Read the latest progress |
| `POST /api/jobs/:jobId/callback` | Deliver authenticated worker events |
| `GET /api/jobs/:jobId/video` | Read result metadata and get a signed preview URL |
| `GET /api/billing` | Read balance, edit cost, credit packs, and recent credit activity |
| `POST /api/billing/checkout` | Buy a credit pack `{"packId","discountCode?"}`: demo grant or Creem test checkout |
| `GET /api/billing/checkouts/:requestId` | Read a checkout and confirm payment with Creem while it is pending |
| `POST /api/research` | Find sources for a topic |
| `POST /api/roast` | Roast a video `{"assetId","heat?"}`: timestamped roast lines with evidence and fixes, a score, `fixInstructions` and a `voiceover` script |
| `POST /api/webhooks/creem` | Receive and verify Creem test webhooks |
| `POST /api/mcp` | Serve stateless MCP |

### Editing and credits

1. The application resolves ready footage and reference assets and reserves the estimated credits against the user and optional `maxCredits`. A revision carries the previous completed job ID in `revisionOf` and adds its output to the reference inputs.
2. `startEditingJob(job): Promise<string>` returns once dispatch is accepted. The `EditJob` envelope contains input download URLs, output object key and upload URL, instructions, optional script/profile/research and budget, plus a callback URL and bearer token. The mock media URLs expire after 30 minutes. `mode` is `autonomous` (the worker's agent plans the cut) or `render` (render `plan`, an `EditPlan`, exactly as written; `mediaUrls` maps each asset ID the plan uses to a signed download URL).
3. The backend initializes `queued`. The worker posts `initializing`, `analyzing`, `transcribing`, `editing`, `rendering`, `uploading`, and then `completed` or `failed`. Callback tokens are job-scoped and stored as hashes. Each event includes `jobId`, `status`, and integer `progress`. A completion includes `result` with the same job ID, reserved output key, and duration in seconds.
4. The worker uploads the MP4 before reporting 100% completion. The backend checks the uploaded output before publishing a version, ignores late events after a terminal state, and restores reserved credits once on failure. Production integration should use Firestore transactions for job state and balances and a durable recovery policy for lost workers. A failed network dispatch can otherwise leave ambiguity about whether a VM launched.
5. The dashboard polls current state in the local demo. Replace this with an owner-scoped Firestore subscription when moving to durable job progress.

### MCP

Configure a Streamable HTTP MCP client with `http://localhost:3000/api/mcp` and run tool discovery, for example `claude mcp add --transport http creator-studio http://localhost:3000/api/mcp`. Without a key, the endpoint uses the web sign-in (the demo user in demo mode).

**Connecting Claude with a key.** Each creator creates a personal connector key under **Connect Claude** on the dashboard (`/api/connector-key`; only a hash is stored, and creating a new key revokes the old one). Claude sends it as the `x-api-key` header (`Authorization: Bearer csk_…` also works). In claude.ai or Claude Desktop, add a custom connector with the server URL, choose "No sign in", and add the header. In Claude Code, run the command the panel shows. claude.ai connects from Anthropic's cloud, so it needs a public HTTPS URL. For a demo, run `cloudflared tunnel --url http://127.0.0.1:3000`, set `APP_BASE_URL` to the tunnel URL and `CONNECTOR_KEY_REQUIRED=true` in `.env.local` (`next dev` reloads it without a restart). `next.config.ts` allows `*.trycloudflare.com` as a dev origin, so the dev server serves its pages through the tunnel. With that setting, `/api/mcp` refuses calls without a key. It exposes `list_creator_profiles`, `create_project`, `get_project`, `list_content_library`, `add_clips_to_project`, `get_upload_url`, `get_upload_link`, `research_topic`, `find_breaking_news`, `watch_niche`, `list_trend_watches`, `get_trends`, `stop_watching_niche`, `start_project_from_trend`, `find_content_gaps`, `start_project_from_gap`, `estimate_cost`, `get_credit_balance`, `list_credit_packs`, `request_credits`, `get_checkout_status`, `get_billing_history`, `list_styles`, `unlock_style`, `analyze_media`, `get_analysis`, `save_style_profile`, `edit_video`, `render_edit_plan`, `get_job_status`, `get_preview_frames`, `get_video`, and `roast_video`, `revise_video`, plus the `create_reel` prompt.

**Connector mode** lets the creator's own Claude do the creative work (see [the agent architecture plan](docs/2026-12-03-agent-architecture-plan.md)). Claude reads the project with `get_project`, runs `analyze_media` and reads each `get_analysis` (shots, pacing, transcript, loudness and a contact-sheet image), saves the learned style with `save_style_profile`, writes an `EditPlan` and renders it with `render_edit_plan`, then reviews `get_preview_frames`. Rendering a plan costs 2 credits, an analysis batch 1, and an autonomous `edit_video` 5. With `EDITOR_MODE=mock`, analysis numbers are made up (`source: "mock"`), and every render returns the sample video.

For an agent flow, get an estimate and balance, create a project, call `get_upload_url` and PUT the source file using the returned headers, then call `edit_video` with the authorized `maxCredits`. Poll `get_job_status` and call `get_video` once complete. Both edit tools return a job ID after dispatch. When the balance runs out, `edit_video` returns a 402 that points the agent to `list_credit_packs` and `request_credits`. `request_credits` returns a Creem checkout URL for the user to pay; the agent cannot pay by itself. It then polls `get_checkout_status` until the pack is credited and retries the edit. MCP is the tool transport. The application owns checkout, account balances and consumption. Live agent access needs identity verification and server-side budget delegation.

## Develop the Boat editing worker

Put local source files in `worker/inputs/` and rendered files in `worker/renders/`. Both directories are ignored by Git. With FFmpeg and FFprobe installed, render the baseline locally or run it on Boat with `BOAT_API_KEY` in `.env.local`.

```sh
mkdir -p worker/inputs worker/renders
npm run edit:local -- public/demo/sample.mp4 worker/renders/local-baseline.mp4
npm run edit:boat -- public/demo/sample.mp4 worker/renders/boat-baseline.mp4
```

For Firebase Storage, set a downloadable HTTPS URL in `.env.local`, for example `SWE_ROADMAP_DOWNLOAD_URL`. The VM fetches the object directly. The filename link on the Firebase object details page or the Firebase Web SDK's `getDownloadURL` supplies a media URL. Treat any embedded access token as a credential. [Firebase download docs](https://firebase.google.com/docs/storage/web/download-files)

```sh
npm run edit:boat -- --from-env SWE_ROADMAP_DOWNLOAD_URL worker/renders/roadmap-baseline.mp4
```

Add `--animate` before the source arguments to render a motion-graphics preview with a push-in, animated viewfinder, scan line, and moving accent bar. This standalone preset uses FFmpeg and retains the source audio.

For a five-second talking-head preview, `--claude --from-env` samples three frames in the VM, sends those stills to the Claude Messages API for title copy and motion direction, and renders the returned plan with FFmpeg. This mode requires `ANTHROPIC_API_KEY`, FFmpeg's `drawtext` filter, and DejaVu fonts on the worker.

```sh
npm run edit:boat -- --claude --from-env SWE_ROADMAP_DOWNLOAD_URL worker/renders/roadmap-claude-opening.mp4
```

Add `--reference-env` to match a finished video. Inside Boat, Faster-Whisper transcribes the five-second source opening, Claude derives a caption style from reference stills, and HyperFrames renders the styled captions over the source. The worker installs the pinned tools and downloads the speech model and headless browser on first use.

```sh
npm run edit:boat -- --claude --from-env SWE_CODING_DOWNLOAD_URL worker/renders/swe-coding-reference-edit.mp4 --reference-env SWE_STYLE_REFERENCE_URL
```

Each standalone invocation creates one private VM, runs the edit, copies the result back, and stops the VM in cleanup. The CLI uses Boat's `small` tier by default. Studio captioned edits use the `default` tier (4 vCPUs and 8 GB RAM). Set `BOAT_WORKER_SIZE` to `small`, `default`, `large`, or `xlarge` to override the tier for either path. Boat has a 30-minute auto-stop as a fallback. The worker needs Node.js 22.7 or later. It installs FFmpeg if the Ubuntu base image lacks it and passwordless `sudo` is available. `BOAT_WORKER_SNAPSHOT` can point to a prepared image with those dependencies. [Boat machine sizes](https://boat.dev/) · [Boat TypeScript SDK](https://docs.boat.dev/sdks/typescript)

The baseline normalizes one clip to H.264/AAC MP4 and preserves the existing footage. The production adapter takes the same source through `EditJob.footageUrls` and sends progress to an HTTPS callback. The standalone CLI stops its VM in cleanup. For portal jobs, a terminal callback schedules a stop and the Boat TTL is the fallback.

### Start Boat automatically from the portal

Set `DATA_MODE=firebase`, `AUTH_MODE=firebase`, `NEXT_PUBLIC_AUTH_MODE=firebase`, and `EDITOR_MODE=boat`. Configure Firebase Admin and the browser bucket CORS as described in the [Firebase backend setup](docs/2026-12-03-firebase-backend.md). Set `BOAT_API_KEY` and an `APP_BASE_URL` with a public HTTPS endpoint the worker can reach for callbacks.

The project page shows the credit cost on the raw footage upload button. The browser uploads directly to Storage, then calls the completion endpoint. The backend checks that the asset belongs to the project owner and the object exists. It reserves credits and queues one job per raw asset, then starts Boat after sending the response. Video versions displays progress and the signed result. Reference uploads only register the file. The automatic job transcribes the clip with Faster-Whisper, tracks the speaker's face, and renders captions with HyperFrames. When project references or saved library videos are ready, the Boat VM samples their signed downloads and asks Claude to match the caption style. A selected learned style profile can supply additional guidance. In the Studio, turn off **Match my style library** for a manual edit to exclude account-level references while keeping project references. Claude follows the Studio prompt for caption style and opening labels, using the references for choices the creator leaves open. For automatic edits, enter the prompt before uploading. Prompt and reference planning need `ANTHROPIC_API_KEY`. Clips can be up to 120 seconds, and the face and safe-area rules apply to all styles.

`AUTO_EDIT_UPLOADS=false` disables automatic kickoff. Set `AUTO_EDIT_UPLOADS=true` with the mock editor to exercise the upload flow without a VM. Next.js schedules provisioning with `after()`, which is best effort if the web process stops before dispatch. Rendering runs in the detached VM.

1. **Storage handoff.** The backend resolves raw and reference objects into expiring HTTPS download URLs, plus a signed output PUT URL and job-scoped callback credentials. Keep storage credentials on the backend.
2. **Talking-head production.** Extract audio with FFmpeg and generate timestamped segments with Faster-Whisper. Use the transcript and creator instructions to draft a validated cut and overlay plan with the Claude Agent SDK. Preserve the original cut and use HyperFrames for captions, graphics, and approved B-roll placements. Pass `ANTHROPIC_API_KEY` into the Claude worker at runtime when using the Anthropic API directly. [Claude API key setup](https://platform.claude.com/docs/en/get-api-key)
3. **Parallel jobs.** Prove two independent jobs with separate output keys, then add a concurrency limit, job-attempt tracking, and terminal cleanup. Use a clean worker snapshot to avoid reinstalling dependencies per job. Share probe/transcript artifacts across variants of the same footage.

## Arctic Express main-track paths

Main-track judging requires working contributions from both Creem and Keenable. The no-key local demo uses mock sponsor data. The optional paths below let the team demo the provider calls with their hackathon accounts.

- **Keenable.** Set `KEENABLE_API_KEY` and restart. **Find sources** and `research_topic` use the official SDK and return ranked sources and excerpts. The dashboard can attach those sources to an edit brief. Source review and full fact-checking remain part of the research workstream. [Official Keenable SDK](https://github.com/keenableai/keenable-sdk)
- **Creem.** Creator Studio sells production credits (5 per edit or revision) as three one-time packs defined in `lib/creem/catalog.ts`: Starter 20 credits for €5, Creator 60 for €12, Studio 150 for €25. Without `CREEM_API_KEY` the dashboard and `request_credits` grant packs immediately for the demo. For Creem test mode:
  1. Turn on test mode in the Creem dashboard, create a test API key, and set `CREEM_API_KEY` (it must start with `creem_test_`; live keys are refused).
  2. Run `npm run creem:setup`. It creates the three packs (linked by `external_id`) and the `ARCTIC25` discount code (25% off once), and is safe to rerun. Restart the dev server.
  3. Optionally register `https://<public-url>/api/webhooks/creem` as a test webhook (for example via `creem listen` or a tunnel) and set `CREEM_WEBHOOK_SECRET`. The handler accepts both Standard Webhooks (`webhook-signature`) and legacy `creem-signature` HMACs, ignores replayed event IDs, grants credits on a paid `checkout.completed`, and removes credits proportionally on `refund.created`.

  With a test key, **Creem's customer-credits wallet holds every balance**: each user is linked to a Creem customer with a `production` credit account, purchases credit it, edits debit it (a 402 when Creem reports `insufficient_balance`), failed edits reverse their debit, and refunds remove credits up to the remaining balance. The **style marketplace** sells one-time licenses for creators' editing styles: each style is a Creem product with a license key and a product split that pays the author their share (70% for the demo style "Arctic Cold Open" by the fictional creator Mira Lind, once `CREEM_DEMO_AUTHOR_STORE_ID` names the recipient store). Locked styles return a 402 with an unlock hint, and the MCP tools `list_styles` and `unlock_style` let agents ask the user to buy one. See `docs/2026-12-03-creem-wallet-and-style-marketplace.md`.

  The app keeps a pending record per checkout, keyed by the `request_id` sent to Creem. After payment Creem returns the buyer to `/dashboard?checkout=<requestId>`, and the dashboard polls until the pack is credited. While a checkout is pending, the status route reads it back from Creem's API, so payments are confirmed even when no webhook can reach a local machine. Both paths grant at most once and check the request ID, checkout ID, product, test mode, and paid order. Pay with test card `4111 1111 1111 1111`. Balances and the credit ledger live in memory in V0; production should move them to Firestore transactions. [Creem docs](https://docs.creem.io), [webhooks](https://docs.creem.io/code/webhooks)
- **HyperFrames.** The worker folder documents where to wire compositions and local renders. [HyperFrames CLI](https://github.com/heygen-com/hyperframes/blob/main/docs/packages/cli.mdx)

The mock MP4 was generated from FFmpeg's synthetic `testsrc2` filter. Use creator-approved media when preparing the public demo. The event brief lists the submission deadline as **18:00 EET on Thursday, December 3**, with a public GitHub link, short description, and a two-minute YouTube demo.
