import { createWriteStream, openAsBlob } from "node:fs";
import { Readable } from "node:stream";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import { pipeline } from "node:stream/promises";

const transferTimeoutMs = 5 * 60 * 1000;

export async function downloadMedia(url: string, path: string) {
  const response = await fetch(url, {
    redirect: "error", signal: AbortSignal.timeout(transferTimeoutMs),
  }).catch(() => undefined);
  if (!response?.ok || !response.body) throw new Error("Media download failed.");
  await pipeline(Readable.fromWeb(response.body as NodeReadableStream<Uint8Array>), createWriteStream(path, { flags: "wx", mode: 0o600 }));
}

export async function uploadMedia(url: string, path: string, method = "PUT", contentType?: string) {
  const body = await openAsBlob(path);
  const response = await fetch(url, {
    method,
    headers: contentType ? { "Content-Type": contentType } : undefined,
    body,
    redirect: "error",
    signal: AbortSignal.timeout(transferTimeoutMs),
  }).catch(() => undefined);
  if (!response?.ok) throw new Error("Media upload failed.");
}
