<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Team workflow (humans, Claude Code and Codex)

This section is the team's own and lives outside the Next.js-managed blocks above. It applies to every agent and every person working in this repo.

### Read context first

Before changing an area, read [`README.md`](README.md) (architecture, contracts, ownership) and the relevant docs in [`docs/`](docs/README.md). Each doc records why something was built, setup outside the repo, and open issues. The newest doc for an area wins.

### Every commit ships a context doc

A git pre-commit hook (`.githooks/pre-commit`, turned on by `npm install` through `prepare`) blocks commits without one.

1. Before committing, copy [`docs/_TEMPLATE.md`](docs/_TEMPLATE.md) to `docs/YYYY-MM-DD-short-topic.md`, or update the existing doc for the same piece of work.
2. Fill in every `_TODO_`: summary, why, what changed, how you tested (and what you could not), setup outside the repo, decisions, open issues, notes for the next agent. Set **Written with** to `Claude Code`, `Codex`, or `by hand`.
3. Add a row to the index table in [`docs/README.md`](docs/README.md).
4. Stage the doc in the same commit as the code.

Never write secret values (API keys, webhook secrets, tokens) in docs, code, or commit messages. Name the variable and who can share it. `.env*` files stay out of Git.

### Working rules

- Stay in your ownership area from the README table, or note the cross-area change in the doc and tell the owner.
- Run `npm run typecheck` before committing.
- Work on a feature branch and open a pull request into `main`. Do not push to `main` directly.
- Do not bypass the hook with `--no-verify` unless a human explicitly asks. Then add the doc in the next commit.
