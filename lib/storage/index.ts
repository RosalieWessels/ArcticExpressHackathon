import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { appUrl } from "@/lib/config";
import { AppError } from "@/lib/http";
import { requireProject } from "@/lib/projects";
import { sampleVideo, store } from "@/lib/projects/store";
import type { User, VideoAsset } from "@/types";
import type { z } from "zod";
import type { uploadInput } from "@/lib/schemas";

const scope = globalThis as typeof globalThis & { creatorStudioStorageKey?: Buffer };
const lifetimeMs = 30 * 60 * 1000;
const maxBytes = 32 * 1024 * 1024;

function signature(assetId: string, method: string, expiry: string) {
  const key = scope.creatorStudioStorageKey ??= randomBytes(32);
  return createHmac("sha256", key).update(`${assetId}:${method}:${expiry}`).digest();
}

export function signedMediaUrl(asset: VideoAsset, method: "GET" | "PUT") {
  if (asset.id === "demo-footage" && method === "GET") return appUrl(sampleVideo);
  const expiry = String(Date.now() + lifetimeMs);
  const token = signature(asset.id, method, expiry).toString("hex");
  return appUrl(`/api/uploads/${asset.id}?expiry=${expiry}&token=${token}`);
}

export function createUpload(user: User, input: z.infer<typeof uploadInput>) {
  requireProject(user, input.projectId);
  const id = randomUUID();
  const asset: VideoAsset = {
    ...input, id, objectKey: `projects/${input.projectId}/inputs/${id}`, ready: false,
  };
  store().assets.set(id, asset);
  return { asset, uploadUrl: signedMediaUrl(asset, "PUT"), method: "PUT", headers: { "Content-Type": asset.contentType } };
}

export async function serveMedia(request: Request, assetId: string) {
  const { searchParams } = new URL(request.url);
  const expiry = searchParams.get("expiry") ?? "";
  const token = searchParams.get("token") ?? "";
  if (!/^\d+$/.test(expiry) || Number(expiry) <= Date.now() || !/^[a-f0-9]{64}$/.test(token) ||
      !timingSafeEqual(signature(assetId, request.method, expiry), Buffer.from(token, "hex"))) {
    throw new AppError(401, "Invalid or expired media URL.");
  }
  const { assets, media } = store();
  const asset = assets.get(assetId);
  if (!asset) throw new AppError(404, "Asset not found.");
  if (request.method === "GET") {
    const content = media.get(asset.objectKey);
    if (!content) throw new AppError(404, "Asset contents not found.");
    return new Response(content, { headers: { "Content-Type": asset.contentType, "Cache-Control": "private, no-store" } });
  }

  if (asset.ready) throw new AppError(409, "This upload is already complete.");
  if (request.headers.get("content-type") !== asset.contentType) throw new AppError(415, "Unexpected media type.");
  if (!request.body || Number(request.headers.get("content-length")) > maxBytes) {
    throw new AppError(413, "Mock uploads must be between 1 byte and 32 MiB.");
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
        throw new AppError(413, "Mock uploads are limited to 32 MiB.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  if (!size) throw new AppError(400, "The upload is empty.");
  if (asset.ready) throw new AppError(409, "This upload is already complete.");
  media.set(asset.objectKey, new Uint8Array(Buffer.concat(chunks)));
  asset.ready = true;
  return new Response(null, { status: 204 });
}
