# Studio tool bar: remove the Revise and Versions tools, which repeated other controls

- **Date:** 2026-12-04
- **Author:** Sangeeths
- **Written with:** Claude Code
- **Branch / PR:** `feature/suggestions`, PR #40
- **Area:** the studio (`components/studio`, Christian's area)

## Summary

The studio's tool bar now has five tools: Media, AI edit, Captions, Audio and Suggestions. **Versions** and **Revise** are gone because each one repeated a control the studio already has. Opening **AI edit** while a finished version is selected now starts a revision of that version, which is what Revise used to do.

## Why

The creator asked to remove tools that duplicate what is already on screen, so customers see only what they need:

- **Versions** opened a list of versions. The version menu under the project title in the top bar shows the same list, with the same status and "Revised from" line, and switches versions the same way.
- **Revise** had no panel of its own. It opened AI edit in revise mode, so it was a second button for AI edit.

## What changed

- `components/studio/toolbar.tsx`: removes the `revise` and `versions` entries, the `versions` tool ID and the `onRevise` and `canRevise` props. Every tool button now opens its own panel.
- `components/studio/studio.tsx`:
  - Removes the Versions panel from the tool sheet.
  - `openTool("ai")` sets `revisionOf` to the selected finished version when AI edit opens and no revision is already set. The direction panel's existing **Cancel** link clears it, which turns the panel back into a fresh edit.
- `components/studio/versions.tsx`: deletes `VersionsPanel`, which nothing uses now. `VersionStatus`, `revisedFrom` and `VersionSummary` stay, because the top bar and the Captions tool use them.

The Captions tool's quick-change chips still call `revise(instruction)`, so they keep adding their change to a revision.

## How to run and test

- `npm run typecheck` is clean.
- Not checked in a browser. To check it: open a project that has a finished version, click **AI edit**, and look for the heading "What should change in version N?". Click **Cancel** and the heading should change to "Describe your video". In a project with no finished version, AI edit should open as a new edit.

## Setup outside the repo

None.

## Decisions and trade-offs

- **Media stays,** even though the timeline's "+" button opens the same panel. The Media panel is the only place to add style references and reel links, and a phone user needs an obvious entry point for footage.
- **AI edit revises by default** when a finished version is selected. After a first edit, creators usually want to change that version. Starting from scratch is one click away (**Cancel**).

## Open issues and next steps

- **Christian:** the tool bar in your area changed: two tools were removed and AI edit now opens in revise mode.
- An older Revise button may still be described in the 2026-12-03 studio docs. Those describe an earlier layout, and this doc supersedes them for the tool bar.

## Notes for the next agent

- Don't add a tool for something the top bar or timeline already does. Version switching lives in the top bar's title menu.
- `revisionOf` is the single source of truth for whether AI edit revises. Set it, rather than adding a separate revise mode.
