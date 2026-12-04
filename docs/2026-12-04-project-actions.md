# Rename, duplicate and delete projects

- **Date:** 2026-12-04
- **Author:** Sangeeths
- **Written with:** Claude Code
- **Branch / PR:** feature/project-actions (PR #35)
- **Area:** `lib/projects`, `app/api/projects`, Projects page and dashboard grid

## Summary

Each project card now has a menu (the ⋯ button in the top-right corner of every card) with Open, Rename, Duplicate and Delete. The Projects page also has a title search, Newest / Oldest / Name sorting, and a project count.

## Why

Projects could only be created. There was no way to clean up test or abandoned projects, fix a name, or start a variant from the same footage.

## What changed

- `lib/projects/store.ts`: `Store.deleteProject(id)` in both stores. It deletes the project, its asset records, their `analyses/{assetId}` docs and its jobs. Firestore deletes the children in batches of 450, then the project, so a failure partway leaves the project listed and the delete can be retried.
- `lib/projects/index.ts`: `renameProject`, `duplicateProject` and `deleteProject`. Duplicate copies footage and references (not outputs) as new asset records that point at the same stored bytes, the same way `addClipsToProject` copies clips. It keeps the creative profile and trend context. Delete returns 409 while an edit is queued or running.
- `app/api/projects/[projectId]/route.ts`: `PATCH` (rename, `{ title }`) and `DELETE` (204). New `app/api/projects/[projectId]/duplicate/route.ts`: `POST` returns the new project (201).
- `lib/schemas.ts`: `updateProjectInput`.
- `components/home/projects-grid.tsx`: card menu plus rename and delete-confirm dialogs. Optional `onProjectsChange` setter so callers update their list without refetching. `components/home/home.tsx` passes it.
- `components/home/projects-page.tsx`: search, sort and count.
- `components/ui/button.tsx` + `app/globals.css`: `destructive` button variant (`.studio-button-destructive`).

## How to run and test

`npm run typecheck` passes. In memory mode (`npm run dev`), tested with curl on throwaway projects: rename (200, and 400 for a blank title), duplicate (the copy has the source's footage; the original keeps its own), delete (204, then GET returns 404), delete of an unknown ID (404). In Chrome on `/projects`: opened the menu, renamed with the keyboard, duplicated, searched, and deleted through the confirm dialog. No console errors.

Not tested: the 409 guard against a running edit, and the Firestore path (no Firebase credentials in this session).

## Setup outside the repo

None. Firestore deletes use the existing `projectId` single-field queries on `assets` and `jobs`, so no new index.

## Decisions and trade-offs

- Stored media bytes are not deleted. Duplicates and library imports share `objectKey`s across projects, so removing bytes safely would need reference counting. Orphaned Storage objects are the cost.
- Credit ledger entries stay. They are account history, not project data.
- The Radix dropdown is `modal={false}`, and dialogs open from the menu's `onCloseAutoFocus`. If a dialog opens while the menu is still closing, the menu takes focus back and typing in the rename field does nothing.

## Open issues and next steps

- Stored media from deleted projects stays in Storage. It needs a cleanup job that checks no other asset uses the same `objectKey`.
- No MCP tools for rename or delete yet (`lib/mcp`).
- No undo after delete.

## Notes for the next agent

`lib/projects` is Oljen's area and `components/home` is Christian's. This change crosses both, so tell them. The menu button sits outside the card's `<Link>` on purpose: a button inside an anchor is invalid HTML and would also navigate.
