# Claude Code instructions

The shared rules for every agent (Claude Code and Codex) and every person live in AGENTS.md. Follow them exactly:

@AGENTS.md

## Claude Code specifics

- When the pre-commit hook blocks a commit, create or update the context doc in `docs/` it asks for, then commit again. Do not use `--no-verify`.
- Commit or push only when the user asks.
