import { randomUUID } from "node:crypto";
import { AppError } from "@/lib/http";
import { store } from "./store";
import type { CreativeProfile, Project, User } from "@/types";

export function listCreatorProfiles(user: User) {
  return [...store().profiles.values()].filter((profile) => profile.ownerId === user.id);
}

export function createCreatorProfile(user: User, input: Omit<CreativeProfile, "id" | "ownerId">) {
  const profile = { ...input, id: randomUUID(), ownerId: user.id };
  store().profiles.set(profile.id, profile);
  return profile;
}

export function listProjects(user: User) {
  return [...store().projects.values()].filter((project) => project.ownerId === user.id).reverse();
}

export function requireProject(user: User, projectId: string) {
  const project = store().projects.get(projectId);
  if (!project || project.ownerId !== user.id) throw new AppError(404, "Project not found.");
  return project;
}

export function createProject(user: User, input: { title: string; creativeProfileId?: string }) {
  // Own profiles or any listed marketplace style; a locked style is enforced when an edit starts.
  const profile = input.creativeProfileId ? store().profiles.get(input.creativeProfileId) : undefined;
  if (input.creativeProfileId && (!profile || (profile.ownerId !== user.id && !profile.listing))) {
    throw new AppError(404, "Creative profile not found.");
  }
  const project: Project = { ...input, id: randomUUID(), ownerId: user.id, createdAt: new Date().toISOString() };
  store().projects.set(project.id, project);
  return project;
}

export function getProject(user: User, projectId: string) {
  const project = requireProject(user, projectId);
  const { assets, jobs } = store();
  return {
    project,
    assets: [...assets.values()].filter((asset) => asset.projectId === projectId),
    jobs: [...jobs.values()].map(({ record }) => record).filter((job) => job.projectId === projectId).reverse(),
  };
}
