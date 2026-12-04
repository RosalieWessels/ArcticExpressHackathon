import { randomUUID } from "node:crypto";
import { AppError } from "@/lib/http";
import { confirmUploaded } from "@/lib/storage";
import { store } from "./store";
import type { CreativeProfile, FootageRole, Project, User, VideoAsset } from "@/types";

export function listCreatorProfiles(user: User) {
  return store().listProfiles(user.id);
}

export async function createCreatorProfile(user: User, input: Omit<CreativeProfile, "id" | "ownerId">) {
  const profile = { ...input, id: randomUUID(), ownerId: user.id };
  await store().saveProfile(profile);
  return profile;
}

export function listProjects(user: User) {
  return store().listProjects(user.id);
}

export async function requireProject(user: User, projectId: string) {
  const project = await store().getProject(projectId);
  if (!project || project.ownerId !== user.id) throw new AppError(404, "Project not found.");
  return project;
}

export async function createProject(user: User, { assetIds, ...input }: { title: string; creativeProfileId?: string; assetIds?: string[] }) {
  // Own profiles or any listed marketplace style; a locked style is enforced when an edit starts.
  if (input.creativeProfileId) {
    const profile = await store().getProfile(input.creativeProfileId);
    if (!profile || (profile.ownerId !== user.id && !profile.listing)) throw new AppError(404, "Creative profile not found.");
  }
  const project: Project = { ...input, id: randomUUID(), ownerId: user.id, createdAt: new Date().toISOString() };
  // Check the clips before saving, so a bad ID does not leave an empty project behind.
  const sources = assetIds?.length ? await libraryClips(user, assetIds) : [];
  await store().saveProject(project);
  if (sources.length) await copyClips(user, project.id, sources, []);
  return project;
}

/** Footage the user owns, by asset ID: each must be a ready clip in one of their projects. */
async function libraryClips(user: User, assetIds: string[]) {
  const unique = [...new Set(assetIds)];
  return Promise.all(unique.map(async (assetId) => {
    const asset = await store().getAsset(assetId);
    // requireProject also rejects style-library items, whose projectId is `library:{uid}`.
    if (!asset || asset.kind !== "footage") throw new AppError(404, "Clip not found in your content library.");
    await requireProject(user, asset.projectId);
    const ready = await confirmUploaded(asset, user.id);
    if (!ready.ready) throw new AppError(409, `${asset.filename} has not finished uploading.`);
    return ready;
  }));
}

/** New asset records in the project that point at the same stored bytes. Clips already there are skipped. */
async function copyClips(user: User, projectId: string, sources: VideoAsset[], existing: VideoAsset[]) {
  const present = new Set(existing.map((asset) => asset.objectKey));
  const added: VideoAsset[] = [];
  for (const source of sources) {
    if (present.has(source.objectKey)) continue;
    present.add(source.objectKey);
    const copy: VideoAsset = {
      ...source,
      id: randomUUID(),
      projectId,
      sourceAssetId: source.sourceAssetId ?? source.id,
      createdAt: new Date().toISOString(),
    };
    await store().saveAsset(copy, user.id);
    added.push(copy);
  }
  return added;
}

/**
 * Adds clips from the content library to a project. Nothing is uploaded or copied in storage, and no edit
 * starts: the clips join the project's footage for the next edit.
 */
export async function addClipsToProject(user: User, projectId: string, assetIds: string[]) {
  await requireProject(user, projectId);
  const [sources, existing] = await Promise.all([libraryClips(user, assetIds), store().listAssets(projectId)]);
  return copyClips(user, projectId, sources, existing);
}

/** Marks footage as a main clip or B-roll. The role is used by the studio and named in the edit brief. */
export async function setClipRole(user: User, assetId: string, role: FootageRole) {
  const asset = await store().getAsset(assetId);
  if (!asset || asset.kind !== "footage") throw new AppError(404, "Clip not found.");
  await requireProject(user, asset.projectId);
  const updated = { ...asset, role };
  await store().saveAsset(updated, user.id);
  return updated;
}

export async function getProject(user: User, projectId: string) {
  // Fetch in parallel; the ownership check still runs before anything is returned.
  const [project, assets, jobs] = await Promise.all([
    requireProject(user, projectId), store().listAssets(projectId), store().listJobs(projectId),
  ]);
  return {
    project,
    assets: await Promise.all(assets.map((asset) => confirmUploaded(asset, user.id))),
    jobs,
  };
}

export async function renameProject(user: User, projectId: string, title: string) {
  const project = { ...(await requireProject(user, projectId)), title };
  await store().saveProject(project);
  return project;
}

/**
 * A copy of the project with its footage and references, ready for a fresh edit. The copies point at the
 * same stored bytes, so nothing is uploaded again. Edits and versions stay with the original.
 */
export async function duplicateProject(user: User, projectId: string) {
  const [source, assets] = await Promise.all([requireProject(user, projectId), store().listAssets(projectId)]);
  const project: Project = {
    ...source,
    id: randomUUID(),
    title: `${source.title.slice(0, 113)} (copy)`,
    createdAt: new Date().toISOString(),
  };
  await store().saveProject(project);
  await copyClips(user, project.id, assets.filter((asset) => asset.kind !== "output"), []);
  return project;
}

/** Deletes a project, its clips, references and versions. Refused while an edit is still running. */
export async function deleteProject(user: User, projectId: string) {
  const [, jobs] = await Promise.all([requireProject(user, projectId), store().listJobs(projectId)]);
  if (jobs.some((job) => job.event.status !== "completed" && job.event.status !== "failed")) {
    throw new AppError(409, "An edit is still running in this project. Delete it once the edit finishes.");
  }
  await store().deleteProject(projectId);
}
