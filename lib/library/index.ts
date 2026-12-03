import type { z } from "zod";
import { AppError } from "@/lib/http";
import { store } from "@/lib/projects/store";
import type { libraryLinkInput, libraryUploadInput } from "@/lib/schemas";
import { confirmUploaded, createAssetUpload, deleteMedia } from "@/lib/storage";
import { startLinkImport } from "@/lib/storage/links";
import type { User, VideoAsset } from "@/types";

/**
 * A creator's style library: reference videos saved to their account (not to one
 * project) and added to every edit automatically, so they don't paste the same
 * reels each time. Items are ordinary reference assets whose projectId is the
 * reserved `library:{uid}`; bytes live in users/{uid}/references/.
 */
export const libraryId = (userId: string) => `library:${userId}`;
export const isLibraryAsset = (asset: VideoAsset) => asset.projectId.startsWith("library:");

const maxItems = 30;
/** How many saved references go into one edit (newest first), to keep jobs fast. */
export const maxPerEdit = 5;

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

export async function removeLibraryItem(user: User, assetId: string) {
  const asset = await store().getAsset(assetId);
  if (!asset || asset.projectId !== libraryId(user.id)) throw new AppError(404, "Style reference not found.");
  await store().deleteAsset(asset.id);
  await deleteMedia(asset);
}

/** The saved references to add to an edit: ready ones, newest first, at most `maxPerEdit`. */
export async function libraryReferencesForEdit(user: User) {
  return (await listStyleLibrary(user)).filter((asset) => asset.ready).slice(0, maxPerEdit);
}
