# Context docs

Every commit ships with a context doc in this folder. These docs are the team's shared memory: a teammate, Claude Code, or Codex can read them to understand why the code looks the way it does, what was set up outside the repo, and what is still open.

## Rules

1. **One doc per piece of work.** Name it `docs/YYYY-MM-DD-short-topic.md`, for example `docs/2026-12-03-creem-payments.md`.
2. **Create or update it in the same commit as the code.** Follow-up commits for the same work update the existing doc instead of adding a new one.
3. **Start from [`_TEMPLATE.md`](_TEMPLATE.md)** and replace every `_TODO_`. The pre-commit hook rejects a doc that still contains `_TODO_`.
4. **Never put secrets in a doc.** Name the variable and say who can share it, for example "`CREEM_API_KEY`: ask Sangeeths".
5. **Write for someone with no context**: a teammate tomorrow or an agent in a fresh session.

## Enforcement

`.githooks/pre-commit` blocks a commit unless it stages a new or changed `docs/YYYY-MM-DD-*.md`. Commits that only touch `docs/` and merge commits are allowed. `npm install` or `npm ci` turns the hook on through the `prepare` script. To turn it on by hand, run:

```sh
git config core.hooksPath .githooks
```

In a real emergency, `git commit --no-verify` skips the hook. Add the doc in the next commit.

## Index

| Date | Doc | Area |
| --- | --- | --- |
| 2026-12-04 | [MCP offers only the tools Boat can run](2026-12-04-mcp-boat-mode.md) | MCP tools, create_reel prompt |
| 2026-12-04 | [Use integer timeouts in the Boat editor](2026-12-04-boat-integer-timeouts.md) | Claude Code startup, HyperFrames render |
| 2026-12-04 | [Import and analyze style references on Boat](2026-12-04-library-analysis.md) | Vercel reference dispatch, Firebase style evidence, Boat |
| 2026-12-04 | [Use images and logos in Studio edits](2026-12-04-studio-image-overlays.md) | Studio Media, uploads, Boat overlays |
| 2026-12-04 | [Show B-roll where the edit uses it](2026-12-04-studio-broll-track.md) | Studio Media, timed cutaways, Boat planning |
| 2026-12-04 | [Start Studio edits from the source timeline](2026-12-04-studio-timeline-edits.md) | Studio timeline, jobs, Boat multi-clip intake |
| 2026-12-04 | [Claude Code editing and a preloaded Boat runtime](2026-12-04-boat-claude-code.md) | Boat provisioning, edit planning, render setup |
| 2026-12-03 | [Atelier README and Main Track overview](2026-12-03-atelier-readme.md) | Repository overview, sponsors, team ownership |
| 2026-12-03 | [Creem payments: credit packs and agent payments](2026-12-03-creem-payments.md) | Creem, billing, MCP |
| 2026-12-03 | [Creem wallet and style marketplace with revenue splits](2026-12-03-creem-wallet-and-style-marketplace.md) | Creem credits, splits, licenses, MCP, dashboard |
| 2026-12-03 | [Firebase backend: Auth, Firestore and per-creator Storage](2026-12-03-firebase-backend.md) | Firebase, storage, projects, jobs |
| 2026-12-03 | [Agent architecture plan: from Instagram style to edited reel](2026-12-03-agent-architecture-plan.md) | MCP, worker, agent, Instagram |
| 2026-12-03 | [Connector-mode MCP tools: analyze, learn a style, render an EditPlan](2026-12-03-agent-mcp-tools.md) | MCP, analysis, jobs, EditPlan |
| 2026-12-03 | [Connect Claude: personal connector keys for the MCP endpoint](2026-12-03-mcp-connector-keys.md) | MCP auth, dashboard |
| 2026-12-03 | [Boat editing and automatic upload dispatch](2026-12-03-boat-upload-dispatch.md) | Boat, portal uploads, jobs, editing |
| 2026-12-03 | [Editing rules for Boat edits](2026-12-03-boat-editing-rules.md) | Worker, Claude prompts, captions |
| 2026-12-03 | [Homepage: Arctic night hero, real creator reels and the snow theme](2026-12-03-homepage.md) | Landing page, theme, header, media |
| 2026-12-03 | [Editing studio: drag-and-drop media, prompt, live progress, versions](2026-12-03-editing-studio.md) | Project page, uploads, jobs UI |
| 2026-12-03 | [Style library and reference links](2026-12-03-reference-links.md) | Library, storage, project page, MCP, analysis |
| 2026-12-03 | [Use the style library in Boat edits](2026-12-03-boat-style-library.md) | Studio, library, Boat |
| 2026-12-03 | [Keenable trend monitor: catch breaking stories in a creator's niche first](2026-12-03-keenable-trend-monitor.md) | Keenable monitors, trends, MCP, dashboard (spec) |
| 2026-12-03 | [Send Studio edit direction to Claude on Boat](2026-12-03-studio-prompt-on-boat.md) | Studio, jobs, Boat |
| 2026-12-03 | [Live previews for Boat edits](2026-12-03-boat-live-preview.md) | Studio, jobs, Storage, Boat |
| 2026-12-03 | [Recover stalled Boat edits in Studio](2026-12-03-studio-upload-recovery.md) | Studio, uploads, jobs, Boat |
| 2026-12-03 | [Keenable trend radar: built (instant search, watches, Make a video, MCP tools)](2026-12-03-keenable-trend-radar.md) | `lib/keenable`, trend routes, Keenable webhook, MCP, store, dashboard |
| 2026-12-03 | [Trend radar sources: web news, research, Instagram, TikTok, X and YouTube Shorts](2026-12-03-trend-radar-sources.md) | `lib/keenable`, trend settings route, MCP, store, dashboard |
| 2026-12-03 | [Welcome credits: 500 instead of 40](2026-12-03-welcome-credits-500.md) | Config, Creem wallet, landing pricing |
| 2026-12-03 | [Rename to Atelier, with the doorway logo](2026-12-03-atelier-brand.md) | Brand, logo, header, titles |
| 2026-12-03 | [App home, sidebar shell, unified Ideas and the night theme](2026-12-03-app-home-and-ideas.md) | App shell, home, ideas, account, studio |
| 2026-12-03 | [Roast mode: a funny, honest review of a video, with a fix for every line](2026-12-03-roast-mode.md) | `lib/roast`, MCP, roast route, credits |
| 2026-12-03 | [Roast works with the Boat editor: edits are measured when they render](2026-12-03-roast-on-boat.md) | Boat worker, jobs, roast, studio |
| 2026-12-03 | [Home: content gaps and projects first, one aligned column](2026-12-03-home-projects-first.md) | Home page |
| 2026-12-03 | [Premium redesign: museum-grade software on the classical brand](2026-12-03-premium-redesign.md) | UI theme, app shell, command palette, every page |
| 2026-12-03 | [Renaissance redesign: Creation of Adam hero, plaster and ink, classical ornaments](2026-12-03-renaissance-redesign.md) | UI theme, homepage, app, brand |
| 2026-12-03 | [Boat picture pop-ups and a local SSH tunnel for Boat jobs](2026-12-03-boat-pictures-and-tunnel.md) | `worker`, `lib/editing`, Studio chips |
| 2026-12-03 | [Content library: reuse uploaded clips and B-roll across projects](2026-12-03-content-library.md) | Content library, projects, studio, MCP |
| 2026-12-03 | [Content gaps: what similar creators post that you don't, and what to post next](2026-12-03-content-gaps.md) | `lib/keenable/gaps.ts`, gaps routes and page, MCP, store |
| 2026-12-03 | [Reference-driven captions and revision playback](2026-12-03-caption-reference-revisions.md) | Boat, jobs, Studio |
| 2026-12-03 | [Roast panel: readable in the light studio](2026-12-03-roast-panel-light.md) | Studio roast panel |
| 2026-12-03 | [Opening motion and reference-driven graphics](2026-12-03-boat-motion-graphics.md) | Boat, Claude animation skill, job callbacks |
| 2026-12-03 | [Larger Boat workers for Studio edits](2026-12-03-boat-long-video-workers.md) | Boat provisioning, Studio edits |
| 2026-12-03 | [Match the references' style and amount of overlays in Boat edits](2026-12-03-reference-style-density.md) | Boat worker, Claude planner, references |
| 2026-12-03 | [Content gaps: the creator's own photo, and fewer missing photos](2026-12-03-gaps-creator-photo.md) | `lib/keenable/gaps.ts`, gaps page |
| 2026-12-03 | [Style marketplace: its own page and a sidebar link](2026-12-03-marketplace-sidebar.md) | Sidebar, command palette, `/marketplace` page |
| 2026-12-03 | [Roast behind an icon in the studio](2026-12-03-roast-icon.md) | Studio UI, roast |
| 2026-12-03 | [Style library: no more stuck "Downloading…" uploads](2026-12-03-library-stuck-upload.md) | Style library page |
| 2026-12-03 | [Bold, rounded graphics and motion through the whole edit](2026-12-03-bold-hook-motion.md) | Boat worker, graphics, camera motion |
| 2026-12-03 | [Graphic text never breaks mid-word, clips or overlaps](2026-12-03-graphic-text-fit.md) | Boat worker, graphics |
| 2026-12-03 | [Boat edits cut to the creator's B-roll](2026-12-03-broll-cutaways.md) | Edit jobs, Boat worker, studio |
| 2026-12-03 | [Tidier media panel in the studio](2026-12-03-tidy-media-panel.md) | Studio |
| 2026-12-03 | [Start Studio edits on click](2026-12-03-manual-studio-edits.md) | Studio, uploads, jobs |
| 2026-12-04 | [Rename, duplicate and delete projects](2026-12-04-project-actions.md) | Projects API, Projects page, dashboard grid |
| 2026-12-04 | [Studio laid out like Instagram Edits, in the Atelier theme](2026-12-04-edits-style-studio.md) | Studio |
| 2026-12-04 | [Creem live payments: real customers can buy credit packs and styles](2026-12-04-creem-live-payments.md) | `lib/creem`, billing UI, starting credits |
| 2026-12-04 | [Brand deals: brands that repeatedly pay for sponsorships in your niche](2026-12-04-brand-deals.md) | Keenable, brand leads, MCP, new page |
| 2026-12-04 | [Browser uploads go to the current origin](2026-12-04-uploads-on-current-origin.md) | Uploads, memory storage |
| 2026-12-04 | [Suggestions replace Roast mode: real measurements, pluggable checks, fixes you can apply](2026-12-04-suggestions.md) | `lib/suggestions`, suggestions route, MCP, studio Suggestions tool |
| 2026-12-04 | [Studio tool bar: remove the Revise and Versions tools](2026-12-04-studio-toolbar-trim.md) | Studio |
| 2026-12-04 | [Selling a style: sample reel, fixed share, payout before sales](2026-12-04-style-seller-flow.md) | Style marketplace, Creem, Creative profiles |
| 2026-12-04 | [Remove the style marketplace for launch](2026-12-04-remove-style-marketplace.md) | `lib/creem`, projects, jobs, MCP, Account, Creative profiles |
| 2026-12-04 | [Claude Code writes the whole edit, copying the reference style](2026-12-04-claude-code-creative-edit.md) | Boat worker, edit jobs |
| 2026-12-04 | [Measured overlay timeline per reference, and photo cards by the head](2026-12-04-overlay-timeline-photo-cards.md) | Boat worker, library evidence, plan schema |
| 2026-12-04 | [Cut dead air out of talking-head footage](2026-12-04-cut-dead-air.md) | Boat worker |
| 2026-12-04 | [Claude Code creative edits by default, planner schema fallback, photo boards](2026-12-04-creative-default-photo-boards.md) | Boat planner, Claude Code creative edit, photo search |
| 2026-12-04 | [Readability check for creative edits](2026-12-04-readability-check.md) | Claude Code creative edit |
| 2026-12-04 | [Sound effects on visible actions](2026-12-04-sound-effects.md) | Boat worker |
| 2026-12-04 | [Several Anthropic API keys with failover](2026-12-04-multiple-anthropic-keys.md) | lib/anthropic, Boat dispatch and worker, suggestions, brand deals |
| 2026-12-04 | [An edit or revision now costs 10 credits](2026-12-04-edit-10-credits.md) | Credits, pricing texts |
| 2026-12-04 | [Pay to start: new accounts buy a pack before using Atelier](2026-12-04-pay-to-start.md) | Creem paywall, checkout return |
| 2026-12-04 | [Admin analytics: videos made, successful edits, sales and credits](2026-12-04-admin-analytics.md) | `lib/admin`, store snapshot, `/admin` page, sidebar |
| 2026-12-04 | [Admins skip pay-to-start, and Connect Claude stays on Account behind it](2026-12-04-admin-paywall-bypass.md) | `lib/admin`, `lib/creem/paywall.ts`, paywall gate |
| 2026-12-04 | [One side panel for the studio, a single brief with an example, and a clean phone layout](2026-12-04-studio-panel-and-mobile.md) | Studio, homepage, app pages on phones |
| 2026-12-04 | [Admin analytics: revenue read live from Creem, next to what Atelier recorded](2026-12-04-creem-revenue-check.md) | `lib/creem/revenue.ts`, admin page, admin table styles |
| 2026-12-04 | [Creative edits start from a beat script: one visual per spoken line](2026-12-04-beat-script.md) | `worker/beat-script.ts`, creative edit brief and skill |
| 2026-12-04 | [Creative edits with a failing script or stacked text are no longer rendered](2026-12-04-broken-script-gate.md) | `worker/layout-check.ts`, creative edit readability gate |
| 2026-12-04 | [Boat edit logs are saved in Firebase Storage, with a View log button for admins](2026-12-04-edit-logs-in-firebase.md) | `worker/job-log.ts`, `lib/jobs`, `lib/storage`, studio monitor, admin API |
| 2026-12-04 | [Boat checks for black frames and text collisions](2026-12-04-boat-render-guards.md) | Boat render validation, creative and planned compositions |
| 2026-12-04 | [Preserve caption timing when source footage is HDR](2026-12-04-hdr-caption-overlap.md) | Boat render, HyperFrames export and layout diagnostics |
