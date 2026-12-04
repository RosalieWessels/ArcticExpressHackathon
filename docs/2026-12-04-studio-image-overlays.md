# Use images and logos in Studio edits

- **Date** 2026-12-04
- **Written with** Codex
- **Area** Studio Media (Christian), project uploads and job dispatch (Oljen), Boat planning and rendering (Rosalie)

## Summary

Add JPEG, PNG, and WebP files under **Media → Images**, beside B-roll. Uploaded images are available for Claude to place on relevant beats. Claude can also use bundled brand logos, including GitHub, or request a topical photo from Wikimedia Commons.

## Why

The worker already supported web photos and some brand logos. Studio needed a place for the creator's own screenshots, photos, and logos. A job could also discard its photos whenever it received B-roll, even if the images served a different beat.

## What changed

- Studio uploads raster files as project images, apart from its video tracks. The app sends signed image URLs to the worker and gives priority to the previous version's images on a revision.
- Boat normalizes images to PNG, shows previews of the available images to the planner, and animates the selected images. Uploaded graphics keep their aspect ratio. A photo or image can coexist with B-roll at separate times.
- The planner can skip all visuals. It can use a bundled SVG for an identified brand, such as the GitHub logo, or request a concrete Commons search for a spoken subject. Automatic photo retrieval filters for a matching file title and Commons metadata marking the file public domain or CC0.

## Run and test

Use an existing Boat Studio project, upload a screenshot in **Images**, and ask Claude to show it on a particular phrase or at a particular second. For an editor-sourced logo, mention a supported brand in the footage and leave the choice to Claude.

- A worker fixture verified PNG thumbnailing and placement, photo relevance and license filters, GitHub vector rendering, and persistence of the uploaded image cue.
- Chrome verified the Images upload flow and a completed mock edit after the job fetched the signed image.
- A large Boat worker used Claude Code to place an uploaded PNG at 0.6 seconds. A pixel check confirmed that it appears in the finished synthetic MP4.
- Type checking and diff checks passed. The Commons filter was exercised with fixtures.

## Setup outside the repo

The worker uses the existing Boat snapshot, Firebase upload configuration, and Wikimedia access. No new credentials are needed.

## Decisions and follow-up

Images can be up to 12 MiB each. The planner sees up to eight uploads per job and may place up to six pictures. Sources without a relevant qualifying image are skipped. The Images section is project media, so the talking-head timeline remains focused on primary video.
