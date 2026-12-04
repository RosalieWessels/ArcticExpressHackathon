import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { z } from "zod";
import { appUrl, dataMode } from "@/lib/config";
import { startBoatReferenceTask, stopBoatExecution } from "@/lib/editing/boat";
import { bucket } from "@/lib/firebase/admin";
import { AppError } from "@/lib/http";
import { store } from "@/lib/projects/store";
import { signedMediaUrl } from "@/lib/storage";
import type { ReferenceWork, User, VideoAsset } from "@/types";
import { overlayKinds, overlayPositions, overlaySizes } from "@/worker/overlay-timeline";
import { referenceAnalysisVersion, type ReferenceEvent } from "@/worker/reference-task";
import { workerKeys } from "@/lib/anthropic/keys";

export const hostedReferences = () => dataMode() === "firebase";
const second = z.number().min(0).max(86_400);
const note = z.string().max(350);
const overlayTimeline = z.object({
  sampledEvery: z.number().positive().max(60), durationSeconds: second,
  events: z.array(z.object({
    start: second, end: second, kind: z.enum(overlayKinds), position: z.enum(overlayPositions), size: z.enum(overlaySizes),
    motion: z.string().max(140), look: z.string().max(160),
  })).max(60),
  perMinute: z.number().min(0).max(10_000), averageSeconds: z.number().min(0).max(86_400), coverage: z.number().min(0).max(1),
  firstAt: second.nullable(),
  byKind: z.partialRecord(z.enum(overlayKinds), z.number().int().min(0)),
  byPosition: z.partialRecord(z.enum(overlayPositions), z.number().int().min(0)),
  punchesPerMinute: z.number().min(0).max(10_000), summary: z.string().max(700),
});
export const referenceEventInput = z.object({
  attempt: z.uuid(),
  video: z.object({ filename: z.string().min(1).max(120), durationSeconds: second.optional() }).optional(),
  style: z.object({
    durationSeconds: second.positive(), cutsPerMinute: z.number().min(0).max(60_000),
    shotStarts: z.array(second).max(400), frameTimes: z.array(second).min(1).max(9),
    captionStyle: note, motion: note, overlays: note, framing: note,
    overlayTimeline: overlayTimeline.optional(), overlayCaption: z.string().max(2000).optional(),
  }).optional(),
  error: z.string().max(300).optional(),
});

const sheetKey = (ownerId: string, id: string, attempt: string) => `users/${ownerId}/reference-style/${id}/${attempt}.jpg`;
/** The overlay example sheet sits next to the style sheet, so deleting the reference's folder removes both. */
export const overlaySheetKey = (styleSheetKey: string) => styleSheetKey.replace(/\.jpg$/, "-overlays.jpg");
const referenceToken = (id: string, attempt: string) => {
  const key = process.env.BOAT_API_KEY?.trim();
  if (!key) throw new AppError(503, "Reference processing is unavailable.");
  return createHmac("sha256", key).update(`reference-task:${id}:${attempt}`).digest("hex");
};

function callbackUrl(id: string) {
  const path = `/api/references/${encodeURIComponent(id)}/callback`;
  const deployment = process.env.VERCEL_ENV === "production"
    ? process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL : process.env.VERCEL_URL;
  if (!process.env.APP_BASE_URL && deployment) return new URL(path, `https://${deployment}`).href;
  return appUrl(path);
}

export function isReferenceWorking(asset: VideoAsset) {
  const work = asset.referenceWork;
  if (work?.status !== "working") return false;
  const timeout = work.executionId ? 12 * 60_000 : 2 * 60_000;
  return Date.now() - Date.parse(work.startedAt) < timeout;
}

function needsReferenceWork(asset: VideoAsset, retry = false) {
  return hostedReferences() && asset.kind === "reference" &&
    (asset.ready ? asset.referenceStyle?.version !== referenceAnalysisVersion : Boolean(asset.sourceUrl)) &&
    (retry || (!asset.error && asset.referenceWork?.status !== "failed")) && !isReferenceWorking(asset);
}

/** Claim an attempt in Firestore before the request returns. A later library poll can reclaim an expired attempt. */
export async function scheduleReferenceWork(ownerId: string, asset: VideoAsset, retry = false) {
  if (!needsReferenceWork(asset, retry)) return;
  const attempt = randomUUID();
  const work: ReferenceWork = { attempt, sheetKey: sheetKey(ownerId, asset.id, attempt), startedAt: new Date().toISOString(), status: "working" };
  let superseded: string | undefined;
  const claimed = await store().updateAsset(asset.id, (current) => {
    superseded = undefined;
    if (current.projectId !== asset.projectId || !needsReferenceWork(current, retry)) return;
    superseded = current.referenceWork?.status === "working" ? current.referenceWork.executionId : undefined;
    return { ...current, error: undefined, referenceWork: work };
  });
  if (claimed) after(async () => {
    if (superseded) await stopBoatExecution(superseded).catch(() => undefined);
    await dispatch(claimed, work);
  });
  return claimed;
}

/** Backfill old references one at a time when a creator opens the library or project. */
export async function refreshReferenceWork(user: User, assets: VideoAsset[]) {
  if (assets.some(isReferenceWorking)) return assets;
  const next = assets.find((asset) => needsReferenceWork(asset));
  if (!next) return assets;
  const updated = await scheduleReferenceWork(user.id, next);
  return updated ? assets.map((asset) => asset.id === updated.id ? updated : asset) : assets;
}

async function dispatch(asset: VideoAsset, work: ReferenceWork) {
  try {
    const sheet = { id: asset.id, objectKey: work.sheetKey, contentType: "image/jpeg" };
    const task = {
      attempt: work.attempt, callbackUrl: callbackUrl(asset.id), callbackToken: referenceToken(asset.id, work.attempt),
      apiKey: workerKeys(),
      ...(asset.ready
        ? { inputUrl: await signedMediaUrl(asset, "GET") }
        : { sourceLink: asset.sourceUrl, videoUploadUrl: await signedMediaUrl(asset, "PUT") }),
      sheetUploadUrl: await signedMediaUrl(sheet, "PUT"),
      overlaySheetUploadUrl: await signedMediaUrl({ ...sheet, objectKey: overlaySheetKey(work.sheetKey) }, "PUT"),
    };
    await startBoatReferenceTask(task, async (executionId) => Boolean(await store().updateAsset(asset.id, (current) =>
      current.referenceWork?.attempt === work.attempt && current.referenceWork.status === "working"
        ? { ...current, referenceWork: { ...current.referenceWork, executionId } } : undefined)));
  } catch (error) {
    console.error("Could not dispatch reference work", asset.id, error instanceof Error ? error.name : "unknown");
    const message = "Could not start the reference worker. Try again.";
    await store().updateAsset(asset.id, (current) => current.referenceWork?.attempt === work.attempt
      ? { ...current, ...(!current.ready && { error: message }), referenceWork: { ...work, status: "failed", error: message } }
      : undefined);
  }
}

export async function applyReferenceEvent(id: string, authorization: string | null, event: ReferenceEvent) {
  const token = authorization?.replace(/^Bearer /, "");
  if (!token || !/^[a-f0-9]{64}$/.test(token) ||
      !timingSafeEqual(Buffer.from(token, "hex"), Buffer.from(referenceToken(id, event.attempt), "hex"))) {
    throw new AppError(401, "Invalid reference callback.");
  }
  let executionId: string | undefined;
  await store().updateAsset(id, (asset) => {
    executionId = undefined;
    const work = asset.referenceWork;
    if (asset.kind !== "reference" || work?.status !== "working" || work.attempt !== event.attempt) return;
    executionId = work.executionId;
    const ready = asset.ready || Boolean(event.video);
    const failure = event.error ?? (!ready || !event.style ? "Reference processing did not finish. Try again." : undefined);
    return {
      ...asset, ready,
      filename: event.video?.filename ?? asset.filename,
      durationSeconds: event.video?.durationSeconds ?? event.style?.durationSeconds ?? asset.durationSeconds,
      error: ready ? undefined : failure,
      referenceWork: failure ? { ...work, status: "failed", error: failure } : undefined,
      ...(ready && event.style && {
        referenceStyle: {
          ...event.style, version: referenceAnalysisVersion,
          sheetKey: work.sheetKey,
        },
      }),
    };
  });
  return executionId;
}

export async function deleteReferenceSheets(ownerId: string, asset: VideoAsset) {
  if (hostedReferences()) await bucket().deleteFiles({ prefix: `users/${ownerId}/reference-style/${asset.id}/` });
}
