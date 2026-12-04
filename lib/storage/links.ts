import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after } from "next/server";
import type { z } from "zod";
import { requireProject } from "@/lib/projects";
import { AppError } from "@/lib/http";
import { hostedReferences, scheduleReferenceWork } from "@/lib/library/reference-work";
import { memoryMedia, store } from "@/lib/projects/store";
import type { referenceLinkInput } from "@/lib/schemas";
import type { User, VideoAsset } from "@/types";
import { downloadReference, friendlyReferenceError } from "@/worker/reference-download";
import { objectKeyFor } from "./index";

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
  if (process.env.VERCEL && !hostedReferences()) {
    throw new AppError(503, "Reference links on Vercel need Firebase storage and the Boat worker.");
  }
  const id = randomUUID();
  const asset: VideoAsset = {
    id, projectId, kind: "reference", filename: `${siteName(url)} video`,
    contentType: "video/mp4", objectKey: objectKeyFor(user.id, "reference", id, "video/mp4"),
    ready: false, sourceUrl: url, createdAt: new Date().toISOString(),
  };
  await store().saveAsset(asset, user.id);
  if (hostedReferences()) return (await scheduleReferenceWork(user.id, asset)) ?? asset;
  after(() => importLink(asset));
  return asset;
}

async function importLink(asset: VideoAsset) {
  const folder = await mkdtemp(join(tmpdir(), "creator-studio-link-"));
  try {
    const { path, title, durationSeconds } = await downloadReference(asset.sourceUrl!, folder);
    memoryMedia().set(asset.objectKey, new Uint8Array(await readFile(path)));
    await store().updateAsset(asset.id, (current) => ({
      ...current, ready: true, filename: title ? `${title}.mp4` : current.filename, durationSeconds,
    }));
  } catch (error) {
    console.error(`Reference link import failed for asset ${asset.id}:`, error instanceof Error ? error.message.slice(0, 300) : error);
    await store().updateAsset(asset.id, (current) => ({ ...current, error: friendlyReferenceError(error) })).catch(() => undefined);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
