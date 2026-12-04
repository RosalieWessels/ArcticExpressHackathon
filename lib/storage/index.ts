import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { appUrl, dataMode } from "@/lib/config";
import { bucket } from "@/lib/firebase/admin";
import { AppError } from "@/lib/http";
import { requireProject } from "@/lib/projects";
import { memoryMedia, sampleObjectKey, sampleVideo, store } from "@/lib/projects/store";
import type { EditPreview, User, VideoAsset } from "@/types";
import type { z } from "zod";
import type { uploadInput } from "@/lib/schemas";
import { maxOverlayImageBytes } from "@/worker/caption-plan";
import { vmSeconds } from "@/worker/runtime";

const scope = globalThis as typeof globalThis & { creatorStudioStorageKey?: Buffer };
const lifetimeMs = 30 * 60 * 1000;
/** URLs handed to a Boat edit stay valid as long as its VM can run, plus a margin for the final upload. */
export const workerUrlLifetimeMs = (vmSeconds + 15 * 60) * 1000;
// Demo mode keeps uploads in the server's memory; Firebase Storage takes creators' full-length footage.
const memoryMaxBytes = 256 * 1024 * 1024;
const storageMaxBytes = 2 * 1024 * 1024 * 1024;
export const uploadLimitBytes = () => dataMode() === "firebase" ? storageMaxBytes : memoryMaxBytes;

const folders = { footage: "raw", reference: "references", image: "images", output: "outputs" } as const;
const extensions: Record<string, string> = {
  "video/mp4": ".mp4", "video/webm": ".webm", "video/quicktime": ".mov",
  "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp",
};

/**
 * Every creator has one folder in Storage:
 *   users/{uid}/raw/{assetId}.mp4         their own footage
 *   users/{uid}/references/{assetId}.mp4  style reference videos
 *   users/{uid}/outputs/{jobId}.mp4       finished edits
 *   users/{uid}/logs/{jobId}.txt          the Boat worker's log of each edit (admins only)
 * Firestore `assets` holds the matching metadata (project, kind, filename, ready).
 */
export function objectKeyFor(ownerId: string, kind: VideoAsset["kind"], id: string, contentType: string) {
  return `users/${ownerId}/${folders[kind]}/${id}${extensions[contentType] ?? ""}`;
}

function signature(assetId: string, method: string, expiry: string) {
  const key = scope.creatorStudioStorageKey ??= randomBytes(32);
  return createHmac("sha256", key).update(`${assetId}:${method}:${expiry}`).digest();
}

/**
 * A short-lived URL the browser or worker can use without Firebase credentials.
 * `sizeLimited` adds a length-range header that the uploader must send (browser uploads only).
 */
export async function signedMediaUrl(asset: Pick<VideoAsset, "id" | "objectKey" | "contentType">, method: "GET" | "PUT", options: { sizeLimited?: boolean; lifetimeMs?: number } = {}) {
  const lifetime = options.lifetimeMs ?? lifetimeMs;
  if (dataMode() === "memory") {
    if (asset.objectKey === sampleObjectKey && method === "GET") return appUrl(sampleVideo);
    const expiry = String(Date.now() + lifetime);
    const token = signature(asset.id, method, expiry).toString("hex");
    return appUrl(`/api/uploads/${asset.id}?expiry=${expiry}&token=${token}`);
  }
  const [url] = await bucket().file(asset.objectKey).getSignedUrl({
    version: "v4",
    action: method === "GET" ? "read" : "write",
    expires: Date.now() + lifetime,
    ...(method === "PUT" && {
      contentType: asset.contentType,
      ...(options.sizeLimited && { extensionHeaders: { "x-goog-content-length-range": `1,${asset.contentType.startsWith("image/") ? maxOverlayImageBytes : storageMaxBytes}` } }),
    }),
  });
  return url;
}

export function signedPreviewUrl(ownerId: string, jobId: string, preview: EditPreview, method: "GET" | "PUT") {
  return signedMediaUrl({
    id: jobId,
    objectKey: `users/${ownerId}/previews/${jobId}/${preview}.jpg`,
    contentType: "image/jpeg",
  }, method, { lifetimeMs: workerUrlLifetimeMs });
}

/** An edit's log from the Boat worker: users/{uid}/logs/{jobId}.txt, written by the worker, read by admins. */
export function logObjectKey(ownerId: string, jobId: string) {
  return `users/${ownerId}/logs/${jobId}.txt`;
}

export function signedLogUrl(ownerId: string, jobId: string, method: "GET" | "PUT") {
  return signedMediaUrl({ id: jobId, objectKey: logObjectKey(ownerId, jobId), contentType: "text/plain" }, method, { lifetimeMs: workerUrlLifetimeMs });
}

/** True when the worker has uploaded a log for this edit. */
export async function hasJobLog(ownerId: string, jobId: string) {
  if (dataMode() !== "firebase") return false;
  const [exists] = await bucket().file(logObjectKey(ownerId, jobId)).exists();
  return exists;
}

export async function createUpload(user: User, input: z.infer<typeof uploadInput>) {
  await requireProject(user, input.projectId);
  return createAssetUpload(user, input);
}

/** Creates the asset record and a signed PUT URL. Callers check that `projectId` belongs to the user. */
export async function createAssetUpload(user: User, input: z.infer<typeof uploadInput>) {
  const id = randomUUID();
  const { role, ...fields } = input;
  const asset: VideoAsset = {
    ...fields, id, objectKey: objectKeyFor(user.id, input.kind, id, input.contentType), ready: false,
    createdAt: new Date().toISOString(),
    ...(input.kind === "footage" && role && { role }),
  };
  await store().saveAsset(asset, user.id);
  const firebase = dataMode() === "firebase";
  const headers: Record<string, string> = { "Content-Type": asset.contentType };
  const maxBytes = asset.kind === "image" ? maxOverlayImageBytes : storageMaxBytes;
  if (firebase) headers["x-goog-content-length-range"] = `1,${maxBytes}`;
  return { asset, uploadUrl: await signedMediaUrl(asset, "PUT", { sizeLimited: firebase }), method: "PUT", headers };
}

/**
 * Marks an asset ready once its bytes are in storage. Memory uploads are marked
 * ready when the PUT finishes; Storage uploads go straight to the bucket, so we
 * check the object the next time anyone asks.
 */
export async function confirmUploaded(asset: VideoAsset, ownerId: string): Promise<VideoAsset> {
  // Link imports (sourceUrl) are marked ready by lib/storage/links.ts once their metadata is saved.
  if (asset.ready || asset.sourceUrl || dataMode() === "memory") return asset;
  const [exists] = await bucket().file(asset.objectKey).exists();
  if (!exists) return asset;
  return (await store().updateAsset(asset.id, (current) => current.ready ? undefined : { ...current, ready: true }))
    ?? (await store().getAsset(asset.id)) ?? asset;
}

/** Removes an asset's bytes from storage. Missing objects are ignored. */
export async function deleteMedia(asset: VideoAsset) {
  if (asset.objectKey === sampleObjectKey) return;
  if (dataMode() === "memory") memoryMedia().delete(asset.objectKey);
  else await bucket().file(asset.objectKey).delete({ ignoreNotFound: true });
}

/** Serves and accepts bytes for the memory demo's signed URLs. */
export async function serveMedia(request: Request, assetId: string) {
  if (dataMode() !== "memory") throw new AppError(404, "Media is served from Firebase Storage.");
  const { searchParams } = new URL(request.url);
  const expiry = searchParams.get("expiry") ?? "";
  const token = searchParams.get("token") ?? "";
  if (!/^\d+$/.test(expiry) || Number(expiry) <= Date.now() || !/^[a-f0-9]{64}$/.test(token) ||
      !timingSafeEqual(signature(assetId, request.method, expiry), Buffer.from(token, "hex"))) {
    throw new AppError(401, "Invalid or expired media URL.");
  }
  const media = memoryMedia();
  const asset = await store().getAsset(assetId);
  if (!asset) throw new AppError(404, "Asset not found.");
  if (request.method === "GET") {
    const content = media.get(asset.objectKey);
    if (!content) throw new AppError(404, "Asset contents not found.");
    return new Response(content, { headers: { "Content-Type": asset.contentType, "Cache-Control": "private, no-store" } });
  }

  if (asset.ready) throw new AppError(409, "This upload is already complete.");
  if (request.headers.get("content-type") !== asset.contentType) throw new AppError(415, "Unexpected media type.");
  const maxBytes = asset.kind === "image" ? maxOverlayImageBytes : memoryMaxBytes;
  const limitMessage = asset.kind === "image" ? "Images can be up to 12 MiB."
    : "Demo-mode uploads can be up to 256 MiB. Use Firebase (DATA_MODE=firebase) for larger videos.";
  if (!request.body || Number(request.headers.get("content-length")) > maxBytes) {
    throw new AppError(413, limitMessage);
  }
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > maxBytes) {
        await reader.cancel();
        throw new AppError(413, limitMessage);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  if (!size) throw new AppError(400, "The upload is empty.");
  if ((await store().getAsset(assetId))?.ready) throw new AppError(409, "This upload is already complete.");
  media.set(asset.objectKey, new Uint8Array(Buffer.concat(chunks)));
  await store().saveAsset({ ...asset, ready: true }, "");
  return new Response(null, { status: 204 });
}
