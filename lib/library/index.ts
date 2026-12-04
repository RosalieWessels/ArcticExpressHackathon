import type { z } from "zod";
import { AppError } from "@/lib/http";
import { store } from "@/lib/projects/store";
import type { libraryLinkInput, libraryUploadInput } from "@/lib/schemas";
import { confirmUploaded, createAssetUpload, deleteMedia, signedMediaUrl } from "@/lib/storage";
import { startLinkImport } from "@/lib/storage/links";
import { stopBoatExecution } from "@/lib/editing/boat";
import { deleteReferenceSheets, overlaySheetKey, refreshReferenceWork, scheduleReferenceWork } from "./reference-work";
import type { ReferenceStyleEvidence, User, VideoAsset } from "@/types";
import { referenceAnalysisVersion } from "@/worker/reference-task";

/**
 * A creator's style library: reference videos saved to their account (not to one
 * project) and added to every edit automatically, so they don't paste the same
 * reels each time. Items are ordinary reference assets whose projectId is the
 * reserved `library:{uid}`; bytes live in users/{uid}/references/.
 */
export const libraryId = (userId: string) => `library:${userId}`;
export const isLibraryAsset = (asset: VideoAsset) => asset.projectId.startsWith("library:");

const maxItems = 30;

const newestFirst = (a: VideoAsset, b: VideoAsset) => (b.createdAt ?? "").localeCompare(a.createdAt ?? "");

export async function listStyleLibrary(user: User) {
  const assets = await store().listAssets(libraryId(user.id));
  return (await Promise.all(assets.map((asset) => confirmUploaded(asset, user.id)))).sort(newestFirst);
}

async function checkRoom(user: User) {
  if ((await store().listAssets(libraryId(user.id))).length >= maxItems) {
    throw new AppError(409, `Your style library holds up to ${maxItems} videos. Remove one to add another.`);
  }
}

export async function addLibraryLink(user: User, input: z.infer<typeof libraryLinkInput>) {
  await checkRoom(user);
  const existing = (await store().listAssets(libraryId(user.id))).find((asset) => asset.sourceUrl === input.url && !asset.error);
  if (existing) throw new AppError(409, "That video is already in your style library.");
  return startLinkImport(user, libraryId(user.id), input.url);
}

export async function createLibraryUpload(user: User, input: z.infer<typeof libraryUploadInput>) {
  await checkRoom(user);
  return createAssetUpload(user, { ...input, projectId: libraryId(user.id), kind: "reference" });
}

async function ownedLibraryAsset(user: User, assetId: string) {
  const asset = await store().getAsset(assetId);
  if (!asset || asset.projectId !== libraryId(user.id)) throw new AppError(404, "Style reference not found.");
  return asset;
}

export async function analyzeLibraryItem(user: User, assetId: string) {
  const asset = await confirmUploaded(await ownedLibraryAsset(user, assetId), user.id);
  if (!asset.ready && !asset.sourceUrl) throw new AppError(409, "The upload has not reached storage yet.");
  return (await scheduleReferenceWork(user.id, asset, true)) ?? asset;
}

export async function removeLibraryItem(user: User, assetId: string) {
  const asset = await ownedLibraryAsset(user, assetId);
  await store().deleteAsset(asset.id);
  if (asset.referenceWork?.executionId) await stopBoatExecution(asset.referenceWork.executionId).catch(() => undefined);
  await Promise.all([deleteMedia(asset), deleteReferenceSheets(user.id, asset)]);
}

/** Supply notes from the entire analyzed library and visual evidence within the edit's reference budget. */
export async function styleEvidenceForEdit(assets: VideoAsset[], visualSlots: number, exampleLimit: number):
  Promise<{ raw: VideoAsset[]; evidence?: ReferenceStyleEvidence }> {
  const ready = assets.filter((asset) => asset.ready);
  const analyzed = ready.filter((asset) => asset.referenceStyle?.version === referenceAnalysisVersion).slice(0, maxItems);
  const examples = (await Promise.all(analyzed.slice(0, Math.min(visualSlots, exampleLimit)).map(async (asset) => {
    const style = asset.referenceStyle!;
    try {
      const sheet = { id: asset.id, objectKey: style.sheetKey, contentType: "image/jpeg" };
      const url = await signedMediaUrl(sheet, "GET");
      const overlayUrl = style.overlayCaption ? await signedMediaUrl({ ...sheet, objectKey: overlaySheetKey(style.sheetKey) }, "GET") : undefined;
      return { url, durationSeconds: style.durationSeconds, frameTimes: style.frameTimes, ...(overlayUrl && { overlayUrl, overlayCaption: style.overlayCaption }) };
    } catch {
      return undefined;
    }
  }))).flatMap((example) => example ? [example] : []);
  const raw = ready.filter((asset) => asset.referenceStyle?.version !== referenceAnalysisVersion).slice(0, visualSlots - examples.length);
  const notes = analyzed.map(({ referenceStyle }) => {
    const { durationSeconds, cutsPerMinute, shotStarts, captionStyle, motion, overlays, framing, overlayTimeline } = referenceStyle!;
    return {
      durationSeconds, cutsPerMinute, shotStarts: shotStarts.slice(0, 10),
      captionStyle: captionStyle.slice(0, 200), motion: motion.slice(0, 200),
      overlays: overlays.slice(0, 200), framing: framing.slice(0, 200),
      ...(overlayTimeline && { overlayTimeline }),
    };
  });
  return { raw, evidence: notes.length ? { notes, examples } : undefined };
}

export async function libraryReferencesForEdit(user: User, visualSlots: number) {
  return styleEvidenceForEdit(await refreshReferenceWork(user, await listStyleLibrary(user)), visualSlots, 3);
}
