import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import type { z } from "zod";
import { appUrl } from "@/lib/config";
import { estimateCost, restoreCredits, spendCredits } from "@/lib/creem/credits";
import { assertStyleAccess } from "@/lib/creem/styles";
import { startEditingJob } from "@/lib/editing";
import { AppError } from "@/lib/http";
import { getProject, requireProject } from "@/lib/projects";
import { store } from "@/lib/projects/store";
import { signedMediaUrl } from "@/lib/storage";
import { jobStatuses, type EditJob, type JobEvent, type JobRecord, type User, type VideoAsset } from "@/types";
import type { editInput, jobEventInput } from "@/lib/schemas";

function hash(token: string) {
  return createHash("sha256").update(token).digest();
}

function scopedJob(user: User, jobId: string) {
  const job = store().jobs.get(jobId);
  if (!job) throw new AppError(404, "Job not found.");
  requireProject(user, job.record.projectId);
  return job;
}

export function getJobStatus(user: User, jobId: string) {
  return scopedJob(user, jobId).record;
}

export function getVideo(user: User, jobId: string) {
  const { record } = scopedJob(user, jobId);
  const asset = store().assets.get(jobId);
  if (record.event.status !== "completed" || !asset?.ready) throw new AppError(409, "The video is not ready.");
  return { asset, result: record.event.result, url: signedMediaUrl(asset, "GET") };
}

export async function submitEdit(user: User, input: z.infer<typeof editInput>) {
  const { project, assets } = getProject(user, input.projectId);
  const creativeProfile = project.creativeProfileId ? store().profiles.get(project.creativeProfileId) : undefined;
  assertStyleAccess(user, creativeProfile);
  const footage = assets.filter((asset) => asset.ready && asset.kind === "footage");
  const references = assets.filter((asset) => asset.ready && asset.kind === "reference");
  if (input.revisionOf) {
    const previous = getVideo(user, input.revisionOf);
    if (previous.asset.projectId !== project.id) throw new AppError(404, "Prior video version not found.");
    references.push(previous.asset);
  }
  if (!footage.length) throw new AppError(409, "Upload footage before starting an edit.");

  const state = store();
  const jobId = randomUUID();
  const callbackToken = randomBytes(32).toString("hex");
  const output: VideoAsset = {
    id: jobId, projectId: project.id, kind: "output", filename: "Edit.mp4",
    contentType: "video/mp4", objectKey: `projects/${project.id}/outputs/${jobId}.mp4`, ready: false,
  };
  const job: EditJob = {
    jobId, projectId: project.id,
    footageUrls: footage.map((asset) => signedMediaUrl(asset, "GET")),
    referenceVideoUrls: references.map((asset) => signedMediaUrl(asset, "GET")),
    instructions: input.instructions, script: input.script, researchContext: input.researchContext,
    creativeProfile,
    maxCredits: input.maxCredits, outputObjectKey: output.objectKey,
    outputUploadUrl: signedMediaUrl(output, "PUT"),
    callbackUrl: appUrl(`/api/jobs/${jobId}/callback`), callbackToken,
  };
  const { credits } = estimateCost();
  const timestamp = new Date().toISOString();
  const record: JobRecord = {
    id: jobId, projectId: project.id, revisionOf: input.revisionOf, credits,
    event: { jobId, status: "queued", progress: 0 }, createdAt: timestamp, updatedAt: timestamp,
  };
  record.creditTransactionId = await spendCredits(user, credits, input.maxCredits === undefined ? undefined : { maxCredits: input.maxCredits }, jobId);
  state.assets.set(output.id, output);
  state.jobs.set(jobId, { record, callbackHash: hash(callbackToken).toString("hex"), outputObjectKey: output.objectKey });

  try {
    record.executionId = await startEditingJob(job);
  } catch {
    await applyJobEvent(jobId, `Bearer ${callbackToken}`, { jobId, status: "failed", progress: 0, message: "Worker dispatch failed." });
    throw new AppError(503, "Could not dispatch the editing job.");
  }
  return record;
}

export async function applyJobEvent(jobId: string, authorization: string | null, input: z.infer<typeof jobEventInput>) {
  const state = store();
  const job = state.jobs.get(jobId);
  const token = /^Bearer ([a-f0-9]{64})$/.exec(authorization ?? "")?.[1];
  if (!job || !token || !timingSafeEqual(hash(token), Buffer.from(job.callbackHash, "hex"))) {
    throw new AppError(401, "Invalid job callback credentials.");
  }
  if (input.jobId !== jobId) throw new AppError(400, "Callback job ID does not match.");
  const { record } = job;
  if (record.event.status === "completed" || record.event.status === "failed") return;
  if (input.status !== "failed" && (
    input.progress < record.event.progress || jobStatuses.indexOf(input.status) < jobStatuses.indexOf(record.event.status)
  )) return;

  const { status, result, ...eventFields } = input;
  let event: JobEvent;
  const ownerId = state.projects.get(record.projectId)!.ownerId;
  if (status === "completed") {
    const asset = state.assets.get(jobId);
    if (input.progress !== 100 || !result || result.jobId !== jobId || result.outputObjectKey !== job.outputObjectKey || !asset?.ready) {
      throw new AppError(409, "Completion requires an uploaded result for this job.");
    }
    const creativeProfile = result.creativeProfile ? { ...result.creativeProfile, ownerId, id: randomUUID() } : undefined;
    if (creativeProfile) state.profiles.set(creativeProfile.id, creativeProfile);
    event = { ...eventFields, status, result: { ...result, creativeProfile } };
    asset.durationSeconds = result.durationSeconds;
  } else {
    if (result || input.progress === 100) throw new AppError(400, "Only completed jobs can report a result or 100% progress.");
    event = { ...eventFields, status, progress: Math.max(input.progress, record.event.progress) };
  }
  record.event = event;
  record.updatedAt = new Date().toISOString();
  // Return the credits after the terminal state is recorded, so a late duplicate event cannot restore twice.
  if (status === "failed") await restoreCredits(ownerId, record.credits, jobId, record.creditTransactionId);
}
