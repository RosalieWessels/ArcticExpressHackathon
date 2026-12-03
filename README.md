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

The default demo needs no credentials or FFmpeg installation. It uses one demo identity, 40 starting credits, 5 credits per edit or revision, and a 20-credit demo pack. State, uploaded bytes, and billing records live in a single Next.js process and reset on restart. Each upload is capped at 32 MiB. The built-in scripts bind to loopback for local use. Use `.env.example` as the template for `.env.local` when changing settings. `APP_BASE_URL` must match the address reachable by the mock worker. For example, set it explicitly when changing ports.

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
- **Persistence and storage** are mock implementations for V0. Firestore will store creator profiles, projects, asset metadata, version and job records, progress, and credit transactions. S3-compatible storage will hold media. Uploads and selected downloads use scoped, expiring URLs. The worker has no Firebase or S3 client.
- **Editing** starts at `lib/editing/index.ts`. The mock runs a background timer against the local server and exercises the same upload and callback contracts planned for Boat. The live adapter will launch the isolated worker, return an execution ID, and leave transcription, editing, and rendering in the VM.
- **Provider switch** defaults to `MOCK_MODE=true`. Setting `MOCK_MODE=false` exposes the unimplemented Firebase/Firestore and Boat boundaries through explicit errors. The optional sponsor demo paths below work with mock mode enabled.

## Firebase web client

Put the config from the Firebase console's web app settings into the `NEXT_PUBLIC_FIREBASE_*` variables in `.env.local`. Call `getFirebaseApp()` from `lib/firebase/client.ts` when wiring Firebase Auth or Firestore. It initializes the Web SDK on first use and reuses the same app. The mock workflow uses its local demo identity. Firebase Admin credentials and server-side ID-token verification are separate integration work. [Firebase web setup](https://firebase.google.com/docs/web/setup)

## Team ownership

| Owner | Starting points | Integration responsibilities |
| --- | --- | --- |
| Rosalie | `lib/editing/`, `worker/`, `scripts/edit.ts` | Boat provisioning and lifecycle, Claude Agent SDK and editing skills, reference analysis, Faster-Whisper, FFmpeg, HyperFrames, media transfer and callbacks |
| Oljen | `lib/firebase/`, `lib/storage/`, `lib/projects/`, `lib/jobs/`, application routes | Firebase Auth and Firestore, ownership and project state, S3-compatible signing, job dispatch, progress and persistent results |
| Sangeeths | `lib/keenable/`, `lib/creem/`, `lib/mcp/`, sponsor routes | Keenable research and source review, Creem checkout and webhooks, durable production credits and budgets, agent access and paid MCP tools |
| Christian | `app/` pages, `components/`, `app/globals.css` | Branding, dashboard, creator onboarding, uploads, script, job status, video preview and revisions, demo and creator testing |

## Integration contracts

`types/index.ts` defines the shared application and worker types. `lib/schemas.ts` validates HTTP and MCP input. API errors use `{"error":"message"}`.

| Method and path | Purpose |
| --- | --- |
| `GET/POST /api/projects` | List or create projects |
| `GET /api/projects/:projectId` | Read project, media, and job/version metadata |
| `GET/POST /api/profiles` | List or create creative profiles |
| `POST /api/uploads` | Issue a signed PUT URL and the required request headers |
| `POST /api/jobs` | Reserve credits and dispatch, returning HTTP 202 with job and execution IDs |
| `GET /api/jobs/:jobId` | Read the latest progress |
| `POST /api/jobs/:jobId/callback` | Deliver authenticated worker events |
| `GET /api/jobs/:jobId/video` | Read result metadata and get a signed preview URL |
| `GET /api/billing` | Read balance and current edit estimate |
| `POST /api/billing/checkout` | Add demo credits or create a Creem test checkout |
| `POST /api/research` | Find sources for a topic |
| `POST /api/webhooks/creem` | Receive and verify Creem test webhooks |
| `POST /api/mcp` | Serve stateless MCP |

### Editing and credits

1. The application resolves ready footage and reference assets and reserves the estimated credits against the user and optional `maxCredits`. A revision carries the previous completed job ID in `revisionOf` and adds its output to the reference inputs.
2. `startEditingJob(job): Promise<string>` returns once dispatch is accepted. The `EditJob` envelope contains input download URLs, output object key and upload URL, instructions, optional script/profile/research and budget, plus a callback URL and bearer token. The mock media URLs expire after 30 minutes.
3. The backend initializes `queued`. The worker posts `initializing`, `analyzing`, `transcribing`, `editing`, `rendering`, `uploading`, and then `completed` or `failed`. Callback tokens are job-scoped and stored as hashes. Each event includes `jobId`, `status`, and integer `progress`. A completion includes `result` with the same job ID, reserved output key, and duration in seconds.
4. The worker uploads the MP4 before reporting 100% completion. The backend checks the uploaded output before publishing a version, ignores late events after a terminal state, and restores reserved credits once on failure. Production integration should use Firestore transactions for job state and balances and a durable recovery policy for lost workers. A failed network dispatch can otherwise leave ambiguity about whether a VM launched.
5. The dashboard polls current state in the local demo. Replace this with an owner-scoped Firestore subscription when moving to durable job progress.

### MCP

Configure a Streamable HTTP MCP client with `http://localhost:3000/api/mcp` and run tool discovery. The local endpoint uses the demo user. It exposes `list_creator_profiles`, `create_project`, `get_upload_url`, `research_topic`, `estimate_cost`, `get_credit_balance`, `edit_video`, `get_job_status`, `get_video`, and `revise_video`.

For an agent flow, get an estimate and balance, create a project, call `get_upload_url` and PUT the source file using the returned headers, then call `edit_video` with the authorized `maxCredits`. Poll `get_job_status` and call `get_video` once complete. Both edit tools return a job ID after dispatch. MCP is the tool transport. The application owns checkout, account balances and consumption. Live agent access needs identity verification and server-side budget delegation.

## Arctic Express main-track paths

Main-track judging requires working contributions from both Creem and Keenable. The no-key local demo uses mock sponsor data. The optional paths below let the team demo the provider calls with their hackathon accounts.

- **Keenable.** Set `KEENABLE_API_KEY` and restart. **Find sources** and `research_topic` use the official SDK and return ranked sources and excerpts. The dashboard can attach those sources to an edit brief. Source review and full fact-checking remain part of the research workstream. [Official Keenable SDK](https://github.com/keenableai/keenable-sdk)
- **Creem.** Set `CREEM_API_KEY` to a test key, `CREEM_PRODUCT_ID` to a one-time test product, and `CREEM_WEBHOOK_SECRET` to the signing secret. Forward `/api/webhooks/creem` to the running local process via a reachable webhook URL and register it in the test dashboard. **Add credits** creates a test checkout. A verified paid `checkout.completed` for the pending request grants the app-owned credit pack at most once per checkout. Return to or refresh the dashboard after webhook delivery to see the balance. This V0 uses the documented checkout and webhook APIs and keeps the production-credit ledger in the app. [Creem API reference](https://docs.creem.io/skills/creem-api/REFERENCE), [webhook reference](https://docs.creem.io/skills/creem-api/WEBHOOKS)
- **Boat and HyperFrames.** The adapter and worker folders document where to wire provisioning and compositions. Start from Boat's TypeScript example and a HyperFrames local render. [Boat SDK docs](https://docs.boat.dev/sdks/overview), [HyperFrames CLI](https://github.com/heygen-com/hyperframes/blob/main/docs/packages/cli.mdx)

The mock MP4 was generated from FFmpeg's synthetic `testsrc2` filter. Use creator-approved media when preparing the public demo. The event brief lists the submission deadline as **18:00 EET on Thursday, December 3**, with a public GitHub link, short description, and a two-minute YouTube demo.
