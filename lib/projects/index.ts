import { randomUUID } from "node:crypto";
import { AppError } from "@/lib/http";
import { confirmUploaded } from "@/lib/storage";
import { store } from "./store";
import type { CreativeProfile, Project, User } from "@/types";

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

export async function createProject(user: User, input: { title: string; creativeProfileId?: string }) {
  // Own profiles or any listed marketplace style; a locked style is enforced when an edit starts.
  if (input.creativeProfileId) {
    const profile = await store().getProfile(input.creativeProfileId);
    if (!profile || (profile.ownerId !== user.id && !profile.listing)) throw new AppError(404, "Creative profile not found.");
  }
  const project: Project = { ...input, id: randomUUID(), ownerId: user.id, createdAt: new Date().toISOString() };
  await store().saveProject(project);
  return project;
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
