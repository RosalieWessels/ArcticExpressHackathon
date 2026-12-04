# Several Anthropic API keys with failover

- **Date:** 2026-12-04
- **Author:** Rosalie
- **Written with:** Claude Code
- **Branch / PR:** pushed straight to `main` at the user's request
- **Area:** `lib/anthropic/keys.ts` (new), Boat dispatch (`lib/editing/boat.ts`, `lib/library/reference-work.ts`), suggestions, brand deals, Boat worker (`worker/api-keys.ts` and every Anthropic call in the worker)

## Summary

The app can use several Anthropic API keys. Put them in `ANTHROPIC_API_KEYS`, separated by commas (spaces and new lines also work). `ANTHROPIC_API_KEY` still works and joins the pool.
- **Spreading the load:** each job and each app request starts at a random key.
- **On the VM:** the worker moves to the next key when one is rejected (401/403), rate limited (429), overloaded (529) or out of credit. Claude Code moves on too when its key is refused.

## Why

To spread edits across several keys, for rate limits and credit, and keep jobs running when one key is exhausted.

## What changed

- **`lib/anthropic/keys.ts` (new):**
  - `anthropicKeys()` reads `ANTHROPIC_API_KEYS` plus `ANTHROPIC_API_KEY`, deduplicated.
  - `hasAnthropicKey()`.
  - `rotatedKeys()`: all keys, starting at a random one.
  - `workerKeys()`: that list as one comma-separated string for Boat jobs.
  - `anthropicClient(options)`: an SDK client on a random key.
- **App call sites:**
  - The Boat edit job (`styleApiKey`), the Claude preview, and reference analysis tasks now send the whole list.
  - Suggestions and brand deals check `hasAnthropicKey()` and build their client with `anthropicClient()`.
- **`worker/api-keys.ts` (new):**
  - `postMessages(keys, {body, headers, signal})` tries the keys in order, working ones first.
  - It moves to the next key on 401, 403, 429 or 529, or on a 400 about credit balance, billing or quota.
  - Auth and credit failures retire the key for the rest of the job. Rate limits and overload don't.
  - Any other error (for example a rejected schema) is returned as it is, without trying other keys.
  - Also `liveKey`, `retireKey` and `keyProblemText` for Claude Code.
- **Worker call sites:** `requestStyle` (planner), `analyzeOverlays`, the reference-task style description and the Claude preview use `postMessages`. The key arguments may now hold a comma-separated list.
- **Claude Code** (`worker/creative-edit.ts` `runClaude`, `worker/claude-code.ts` `runClaudeCode`) gets the first working key. If the session fails with an auth, credit or rate-limit error, that key is retired and the session runs once more with the next key. In creative mode it needs at least 3 minutes left.
- **`lib/editing/boat.ts`:** ships `api-keys.ts`, and its error messages name both variables.
- **`.env.example`:** documents `ANTHROPIC_API_KEYS`.

## How to run and test

- **Typecheck and build pass,** and every worker import is shipped. The import check caught `api-keys.ts` missing from `workerFiles` before commit.
- **Pool:** `ANTHROPIC_API_KEYS=" sk-a, sk-b\nsk-c ,,"` with `ANTHROPIC_API_KEY=sk-b` gives `[sk-a, sk-b, sk-c]`, and 50 rotations started at all three.
- **Failover, with a mocked `fetch`:**
  - key 1 returns 400 "credit balance is too low", key 2 returns 429, key 3 succeeds: 200 from key 3;
  - afterwards the live key is key 2 (key 1 retired, key 2 only rate limited);
  - a single exhausted key returns its own error;
  - a 400 "schema too complex" isn't retried on other keys.
- **Claude Code:** a stand-in `claude` that refuses `k1` ("Invalid API key") made the creative edit retry on `k2` and finish.

**Not tested:** real keys on Boat.

## Setup outside the repo

In Vercel, set `ANTHROPIC_API_KEYS=key1,key2,key3`, then redeploy. Keep `ANTHROPIC_API_KEY` to one key or leave it empty: the Anthropic SDK also reads that variable directly, and a comma-separated value there would break SDK clients.

## Decisions and trade-offs

- **A new variable,** not a list in `ANTHROPIC_API_KEY`, for the reason above.
- **The worker gets the keys as one string** in the existing `styleApiKey` and `apiKey` fields, so no job type had to change. The keys go to the private, no-env VM, the same as the single key did before.
- **A random start per job,** not round-robin, because the app runs serverless with no shared counter.
- **App-side SDK calls (suggestions, brand deals) pick a random key but don't fail over.** They're short, single requests.

## Open issues and next steps

- Usage per key isn't tracked. Check each key's console for spend.

## Notes for the next agent

- New Anthropic calls in the worker go through `postMessages` (or `liveKey` for tools that take one key).
- New app code uses `anthropicClient()` or `workerKeys()`, never `process.env.ANTHROPIC_API_KEY` directly.
