import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { z } from "zod";
import { dataMode } from "@/lib/config";
import { bucket } from "@/lib/firebase/admin";
import { requireProject } from "@/lib/projects";
import { memoryMedia, store } from "@/lib/projects/store";
import type { referenceLinkInput } from "@/lib/schemas";
import type { User, VideoAsset } from "@/types";
import { objectKeyFor } from "./index";

const maxBytes = 200 * 1024 * 1024;
const timeoutMs = 3 * 60 * 1000;

function siteName(url: string) {
  const host = new URL(url).hostname;
  if (host.includes("instagram")) return "Instagram";
  if (host.includes("tiktok")) return "TikTok";
  return "YouTube";
}

/**
 * Adds a style reference from an Instagram, TikTok or YouTube link. Returns at once
 * with a not-ready asset; the video downloads in the background into
 * users/{uid}/references/ and the asset becomes ready (or gets `error`).
 */
export async function addReferenceLink(user: User, input: z.infer<typeof referenceLinkInput>) {
  await requireProject(user, input.projectId);
  return startLinkImport(user, input.projectId, input.url);
}

/** Saves a not-ready reference and starts the download. Callers check that `projectId` belongs to the user. */
export async function startLinkImport(user: User, projectId: string, url: string) {
  const id = randomUUID();
  const asset: VideoAsset = {
    id, projectId, kind: "reference", filename: `${siteName(url)} video`,
    contentType: "video/mp4", objectKey: objectKeyFor(user.id, "reference", id, "video/mp4"),
    ready: false, sourceUrl: url, createdAt: new Date().toISOString(),
  };
  await store().saveAsset(asset, user.id);
  void importLink(asset, user.id);
  return asset;
}

/** Runs yt-dlp without a shell. The URL goes after `--`, so it can never be read as an option. */
function download(url: string, folder: string) {
  const args = [
    "--no-playlist", "--no-progress", "--quiet", "--no-warnings",
    "--max-filesize", String(maxBytes),
    // Prefer a single MP4 with sound; otherwise merge the best MP4 video and audio with ffmpeg.
    "-f", "b[ext=mp4][vcodec!=none][acodec!=none]/bv*[ext=mp4]+ba[ext=m4a]/bv*+ba/b",
    "--merge-output-format", "mp4",
    "--write-info-json",
    "-o", join(folder, "video.%(ext)s"),
  ];
  // Instagram often only serves videos to signed-in viewers. Opt in to reuse a local browser's session.
  if (process.env.YT_DLP_COOKIES_FROM_BROWSER) args.push("--cookies-from-browser", process.env.YT_DLP_COOKIES_FROM_BROWSER);
  args.push("--", url);

  return new Promise<void>((resolve, reject) => {
    const child = spawn(process.env.YT_DLP_PATH || "yt-dlp", args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (chunk) => { stderr = (stderr + chunk).slice(-2000); });
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.on("error", (error: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      reject(new Error(error.code === "ENOENT" ? "missing-downloader" : error.message));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(stderr.trim() || `yt-dlp exited with code ${code}`));
    });
  });
}

function friendlyError(error: unknown) {
  const detail = error instanceof Error ? error.message : String(error);
  if (detail === "missing-downloader") return "The server can't download links yet: install yt-dlp (brew install yt-dlp).";
  if (/login|log in|sign in|cookies|rate-limit|private/i.test(detail)) {
    return "This video needs a signed-in viewer or is private. Try another link, or download it and upload the file.";
  }
  if (/File is larger|max-filesize/i.test(detail)) return "This video is larger than 200 MB.";
  return "Couldn't download this link. Check that it opens a single public video.";
}

async function importLink(asset: VideoAsset, ownerId: string) {
  const folder = await mkdtemp(join(tmpdir(), "creator-studio-link-"));
  try {
    await download(asset.sourceUrl!, folder);
    const files = await readdir(folder);
    const video = files.find((name) => name.startsWith("video.") && name.endsWith(".mp4"));
    if (!video) throw new Error("No MP4 was produced.");
    const path = join(folder, video);
    if ((await stat(path)).size > maxBytes) throw new Error("File is larger than max-filesize");

    const info = await readFile(join(folder, "video.info.json"), "utf8").then(JSON.parse).catch(() => ({}));
    const title = typeof info.title === "string" && info.title.trim()
      ? info.title.trim().replace(/[\r\n]+/g, " ").slice(0, 100)
      : asset.filename;

    if (dataMode() === "firebase") {
      await bucket().upload(path, {
        destination: asset.objectKey, contentType: "video/mp4", metadata: { metadata: { sourceUrl: asset.sourceUrl! } },
      });
    } else {
      memoryMedia().set(asset.objectKey, new Uint8Array(await readFile(path)));
    }
    await store().saveAsset({
      ...asset, ready: true, filename: `${title}.mp4`,
      durationSeconds: typeof info.duration === "number" ? Math.round(info.duration) : undefined,
    }, ownerId);
  } catch (error) {
    console.error(`Reference link import failed for asset ${asset.id}:`, error instanceof Error ? error.message.slice(0, 300) : error);
    await store().saveAsset({ ...asset, error: friendlyError(error) }, ownerId).catch(() => undefined);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
