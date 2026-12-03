# Connect Claude: personal connector keys for the MCP endpoint

- **Date:** 2026-12-03
- **Author:** Sangeeths
- **Written with:** Claude Code
- **Branch / PR:** `feature/mcp-connector-auth` (PR #5); tunnel follow-up on `feature/connector-tunnel-dev`
- **Area:** new `lib/connector`, `app/api/mcp`, new `app/api/connector-key`, dashboard. Cross-area: `lib/projects/store.ts` (Oljen), `components/dashboard/*` and `app/globals.css` (Christian)

## Summary

This is step 3 of the [agent architecture plan](2026-12-03-agent-architecture-plan.md). A creator can create a personal connector key under **Connect Claude** on the dashboard and add Creator Studio to their own Claude: claude.ai, Claude Desktop or Claude Code. `/api/mcp` resolves the creator from the key. With `CONNECTOR_KEY_REQUIRED=true`, it refuses calls without one, so the app can be put behind a public tunnel for the claude.ai demo.

## Why

Creators use their own Claude plan through an MCP connector. Two things were missing:

- **An identity for Claude's calls.** Firebase ID tokens expire after an hour, and a connector can't refresh them. Custom connectors in claude.ai can send a fixed header with "No sign in", so a long-lived personal key fits.
- **Protection once the endpoint is public.** Without a key, the endpoint used the demo user. That's fine on localhost, but not on a public URL.

## What changed

- **`lib/connector/index.ts` (new):**
  - Keys look like `csk_` + 43 base64url characters (32 random bytes). Only the SHA-256 hash is stored, with a snapshot of the user's name and email.
  - `createConnectorKey` replaces the user's old key and returns the plain key once. Also `getConnectorKeyInfo` and `revokeConnectorKey`.
  - `requireMcpUser(request)` takes the key from `x-api-key`, or from `Authorization: Bearer csk_…`. With a valid key, the origin check is skipped: a browser never sends that header by itself, so cross-site requests can't abuse it.
  - Without a key: a 401 when `CONNECTOR_KEY_REQUIRED=true`; otherwise the origin check and `requireUser` (web sign-in) apply as before.
  - The info view reports whether the MCP URL is public HTTPS, so the panel can warn that claude.ai can't reach localhost.
- **`app/api/mcp/route.ts`:** uses `requireMcpUser`.
- **`app/api/connector-key/route.ts` (new):** for the signed-in creator. `GET` returns the status (URL, header, last four characters, created time), `POST` creates or replaces the key (201, shown once, `no-store`), and `DELETE` revokes it.
- **`lib/projects/store.ts`:**
  - `saveConnectorKey`, `getConnectorKey(hash)`, `getUserConnectorKey`, `deleteUserConnectorKey` in both stores.
  - In Firestore, `connectorKeys/{hash}`, with `users/{uid}.connectorKeyHash` pointing at the user's one key. Replace and revoke run in transactions.
- **`components/dashboard/connect-claude.tsx` (new) and `dashboard.tsx`:** the "Connect Claude" panel:
  - server URL with copy, and a warning when it isn't public
  - create, replace (with a confirm) and revoke the key; the key is shown once with copy
  - steps for claude.ai and Claude Desktop, and a ready-to-copy Claude Code command
- **`app/globals.css`:** small `.connect-*` rules. Grid items get `min-width: 0` so long URLs truncate instead of overflowing.
- **`.env.example`, `README.md`:** `CONNECTOR_KEY_REQUIRED`, connector setup, and the tunnel recipe.
- **`next.config.ts` (new, tunnel follow-up):** `allowedDevOrigins: ["*.trycloudflare.com"]`. Next 16 blocks cross-origin requests to dev-only resources by default, so without it the dev server doesn't fully serve its pages through a quick tunnel. It only affects `next dev`, not production builds.

## How to run and test

- `npm run typecheck` and `npm run build` pass.
- **Key-auth script** (scratchpad, not in the repo) against a production build, with the key optional and with it required. All 23 checks passed:
  - status shows the URL and header; a key is created once and hidden afterwards
  - MCP works with `x-api-key` and with `Bearer csk_…`; a key bypasses the origin check
  - unknown and malformed keys get 401
  - without a key: the demo fallback when optional, a foreign origin still 403, and 401 when required
  - replacing a key invalidates the old one; revoking works
- **In Chrome** (dashboard on the dev server): the panel renders with no console errors, "Create key" shows the key once, and the localhost warning appears. Fixed: long values overflowed the panel.
- **Through a Cloudflare quick tunnel** (tunnel follow-up, dev server with `CONNECTOR_KEY_REQUIRED=true`): `/dashboard` returns 200; `/api/mcp` returns 401 without a key and with a wrong key; with a temporary key, `initialize` and `tools/list` (23 tools) succeed. The temporary key was revoked afterwards.
- **Not tested:**
  - a real claude.ai connector over the tunnel (the creator adds it in claude.ai with their own key)
  - Firestore mode (no Firebase admin key on this machine)
  - `AUTH_MODE=firebase` sign-in for the key routes, though they use the same `requireUser` as every other route

## Setup outside the repo

For the claude.ai demo:

1. Run `cloudflared tunnel --url http://127.0.0.1:3000`. `cloudflared` is installed through Homebrew.
2. In `.env.local`, set `APP_BASE_URL=https://<name>.trycloudflare.com` and `CONNECTOR_KEY_REQUIRED=true`. `next dev` reloads `.env.local` by itself; restart only if the panel still shows the old URL.
3. Create a key under Connect Claude, then add the connector in claude.ai: Settings → Connectors → custom connector, the URL, "No sign in", and the `x-api-key` header.

A quick tunnel's URL changes every run, so update `APP_BASE_URL` each time. With `DATA_MODE=firebase`, also add the tunnel origin to the bucket CORS (`CORS_ORIGINS`, then `npm run firebase:setup`).

## Decisions and trade-offs

- **A fixed key now, OAuth later.** claude.ai supports both. The key needed no OAuth server, which matters on hackathon day. OAuth on top of Firebase Auth stays the long-term plan: "Sign in" in Claude, with nothing to copy.
- **One key per user.** It's simpler to explain and to revoke; a new key replaces the old one.
- **The user is snapshotted in the key record.** MCP calls with a key never touch Firebase Auth, so they keep working after the creator's ID token expires.
- **The key is optional by default.** Local development and the existing MCP tests keep working without one. Anyone exposing the app publicly must set `CONNECTOR_KEY_REQUIRED=true`; the README says so.

## Open issues and next steps

- Test a real claude.ai connector through the tunnel, and check whether claude.ai shows tool-result images (contact sheets, preview frames).
- **With a public tunnel, the dashboard and the other API routes stay open in demo auth mode.** Only `/api/mcp` is protected by the key. For anything beyond a short demo, use `AUTH_MODE=firebase` or a real deploy.
- **Christian:** restyle the Connect Claude panel. It's functional, not designed.
- Later: OAuth 2.1 for the connector, a "last used" time per key, and rate limiting per key.

## Notes for the next agent

- Never log or store a plain key. Hash it with `hashKey` (SHA-256) and compare hashes.
- `requireMcpUser` belongs only on `/api/mcp`. The dashboard routes keep `requireUser`, so a leaked connector key can't manage keys or use the web UI.
- Replacing a key in the UI uses `window.confirm`. Browser automation should avoid that button, or expect the dialog.
