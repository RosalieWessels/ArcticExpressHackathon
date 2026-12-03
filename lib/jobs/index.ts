import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import type { z } from "zod";
import { appUrl } from "@/lib/config";
import { estimateCost, reserveCredits, restoreCredits } from "@/lib/creem/credits";
import { startEditingJob } from "@/lib/editing";
import { AppError } from "@/lib/http";
import { libraryReferencesForEdit } from "@/lib/library";
import { getProject, requireProject } from "@/lib/projects";
import { store } from "@/lib/projects/store";
import { confirmUploaded, objectKeyFor, signedMediaUrl } from "@/lib/storage";
import { jobStatuses, type CreativeProfile, type EditJob, type JobEvent, type JobRecord, type User, type VideoAsset } from "@/types";
import type { editInput, jobEventInput } from "@/lib/schemas";

function hash(token: string) {
  return createHash("sha256").update(token).digest();
}

async function scopedJob(user: User, jobId: string) {
  const job = await store().getJob(jobId);
  if (!job) throw new AppError(404, "Job not found.");
  await requireProject(user, job.record.projectId);
  return job;
}

export async function getJobStatus(user: User, jobId: string) {
  return (await scopedJob(user, jobId)).record;
}

export async function getVideo(user: User, jobId: string) {
  const { record } = await scopedJob(user, jobId);
  const asset = await store().getAsset(jobId);
  if (record.event.status !== "completed" || !asset?.ready) throw new AppError(409, "The video is not ready.");
  return { asset, result: record.event.result, url: await signedMediaUrl(asset, "GET") };
}

export async function submitEdit(user: User, input: z.infer<typeof editInput>) {
  const { project, assets } = await getProject(user, input.projectId);
  const footage = assets.filter((asset) => asset.ready && asset.kind === "footage");
  const references = assets.filter((asset) => asset.ready && asset.kind === "reference");
  if (input.revisionOf) {
    const previous = await getVideo(user, input.revisionOf);
    if (previous.asset.projectId !== project.id) throw new AppError(404, "Prior video version not found.");
    references.push(previous.asset);
  }
  if (!footage.length) throw new AppError(409, "Upload footage before starting an edit.");
  // The creator's saved style library applies to every edit unless they turn it off.
  if (input.useStyleLibrary !== false) references.push(...await libraryReferencesForEdit(user));

  const state = store();
  const jobId = randomUUID();
  const callbackToken = randomBytes(32).toString("hex");
  const output: VideoAsset = {
    id: jobId, projectId: project.id, kind: "output", filename: "Edit.mp4",
    contentType: "video/mp4", objectKey: objectKeyFor(user.id, "output", jobId, "video/mp4"), ready: false,
  };
  const [footageUrls, referenceVideoUrls, outputUploadUrl, creativeProfile] = await Promise.all([
    Promise.all(footage.map((asset) => signedMediaUrl(asset, "GET"))),
    Promise.all(references.map((asset) => signedMediaUrl(asset, "GET"))),
    signedMediaUrl(output, "PUT"),
    project.creativeProfileId ? state.getProfile(project.creativeProfileId) : undefined,
  ]);
  const job: EditJob = {
    jobId, projectId: project.id, footageUrls, referenceVideoUrls,
    instructions: input.instructions, script: input.script, researchContext: input.researchContext,
    creativeProfile, maxCredits: input.maxCredits, outputObjectKey: output.objectKey, outputUploadUrl,
    callbackUrl: appUrl(`/api/jobs/${jobId}/callback`), callbackToken,
  };
  const { credits } = estimateCost();
  const timestamp = new Date().toISOString();
  const record: JobRecord = {
    id: jobId, projectId: project.id, revisionOf: input.revisionOf, credits,
    event: { jobId, status: "queued", progress: 0 }, createdAt: timestamp, updatedAt: timestamp,
  };
  await reserveCredits(user, credits, input.maxCredits === undefined ? undefined : { maxCredits: input.maxCredits }, jobId);
  try {
    await state.saveAsset(output, user.id);
    await state.saveJob({ record, ownerId: user.id, callbackHash: hash(callbackToken).toString("hex"), outputObjectKey: output.objectKey });
  } catch (error) {
    await restoreCredits(user.id, credits, jobId);
    throw error;
  }

  try {
    record.executionId = await startEditingJob(job);
  } catch {
    await applyJobEvent(jobId, `Bearer ${callbackToken}`, { jobId, status: "failed", progress: 0, message: "Worker dispatch failed." });
    throw new AppError(503, "Could not dispatch the editing job.");
  }
  const executionId = record.executionId;
  await state.updateJob(jobId, ({ record: current }) => ({ ...current, executionId }));
  return record;
}

const isTerminal = (status: JobEvent["status"]) => status === "completed" || status === "failed";

export async function applyJobEvent(jobId: string, authorization: string | null, input: z.infer<typeof jobEventInput>) {
  const state = store();
  const job = await state.getJob(jobId);
  const token = /^Bearer ([a-f0-9]{64})$/.exec(authorization ?? "")?.[1];
  if (!job || !token || !timingSafeEqual(hash(token), Buffer.from(job.callbackHash, "hex"))) {
    throw new AppError(401, "Invalid job callback credentials.");
  }
  if (input.jobId !== jobId) throw new AppError(400, "Callback job ID does not match.");
  if (isTerminal(job.record.event.status)) return;

  const { status, result, ...eventFields } = input;
  const ownerId = job.ownerId;
  let output: VideoAsset | undefined;
  let creativeProfile: CreativeProfile | undefined;
  if (status === "completed") {
    const asset = await state.getAsset(jobId);
    output = asset && await confirmUploaded(asset, ownerId);
    if (input.progress !== 100 || !result || result.jobId !== jobId || result.outputObjectKey !== job.outputObjectKey || !output?.ready) {
      throw new AppError(409, "Completion requires an uploaded result for this job.");
    }
    creativeProfile = result.creativeProfile ? { ...result.creativeProfile, ownerId, id: randomUUID() } : undefined;
  } else if (result || input.progress === 100) {
    throw new AppError(400, "Only completed jobs can report a result or 100% progress.");
  }

  const { after } = await state.updateJob(jobId, ({ record }) => {
    if (isTerminal(record.event.status)) return undefined;
    if (status !== "failed" && (
      input.progress < record.event.progress || jobStatuses.indexOf(status) < jobStatuses.indexOf(record.event.status)
    )) return undefined;
    const event: JobEvent = status === "completed"
      ? { ...eventFields, status, result: { ...result!, creativeProfile } }
      : { ...eventFields, status, progress: Math.max(input.progress, record.event.progress) };
    return { ...record, event, updatedAt: new Date().toISOString() };
  });
  if (!after) return;

  // Side effects run once: only the request that moved the job to a terminal state gets here.
  if (status === "completed") {
    await Promise.all([
      creativeProfile && state.saveProfile(creativeProfile),
      state.saveAsset({ ...output!, durationSeconds: result!.durationSeconds }, ownerId),
    ]);
  } else if (status === "failed") {
    await restoreCredits(ownerId, after.credits, jobId);
  }
}
