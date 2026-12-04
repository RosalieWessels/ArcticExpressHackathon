import { createWriteStream, openAsBlob } from "node:fs";
import { Readable, Transform } from "node:stream";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import { pipeline } from "node:stream/promises";

const transferTimeoutMs = 5 * 60 * 1000;

export async function downloadMedia(url: string, path: string, limits?: { timeoutMs: number; maxBytes: number; headers?: HeadersInit }) {
  const response = await fetch(url, {
    redirect: "error", headers: limits?.headers, signal: AbortSignal.timeout(limits?.timeoutMs ?? transferTimeoutMs),
  }).catch(() => undefined);
  if (!response?.ok || !response.body) throw new Error("Media download failed.");
  const source = Readable.fromWeb(response.body as NodeReadableStream<Uint8Array>);
  const destination = createWriteStream(path, { flags: "wx", mode: 0o600 });
  if (!limits) return pipeline(source, destination);
  let bytes = 0;
  const cap = new Transform({ transform(chunk: Buffer, _encoding, done) {
    bytes += chunk.length;
    if (bytes > limits.maxBytes) done(new Error("Media exceeds the style-reference size limit."));
    else done(null, chunk);
  } });
  await pipeline(source, cap, destination);
}

export async function uploadMedia(url: string, path: string, method = "PUT", contentType?: string, timeoutMs = transferTimeoutMs) {
  const body = await openAsBlob(path);
  const response = await fetch(url, {
    method,
    headers: contentType ? { "Content-Type": contentType } : undefined,
    body,
    redirect: "error",
    signal: AbortSignal.timeout(timeoutMs),
  }).catch(() => undefined);
  if (!response?.ok) throw new Error("Media upload failed.");
}
