import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import type { z } from "zod";
import { appUrl, autoEditUploads, dataMode, editorMode } from "@/lib/config";
import { estimateCost, restoreCredits, spendCredits } from "@/lib/creem/credits";
import { assertStyleAccess } from "@/lib/creem/styles";
import { startEditingJob } from "@/lib/editing";
import { inspectBoatExecution, stopBoatExecution } from "@/lib/editing/boat";
import { AppError } from "@/lib/http";
import { libraryReferencesForEdit } from "@/lib/library";
import { getProject, requireProject } from "@/lib/projects";
import { store, type StoredJob } from "@/lib/projects/store";
import { confirmUploaded, objectKeyFor, signedMediaUrl, signedPreviewUrl } from "@/lib/storage";
import { maxBrollClips, maxStyleReferences } from "@/worker/caption-plan";
import {
  jobStatuses, type CreativeProfile, type EditJob, type EditMode, type EditPlan, type JobEvent, type JobRecord, type User, type VideoAsset,
} from "@/types";
import { jobEventInput } from "@/lib/schemas";
import type { editInput, uploadCompletionInput } from "@/lib/schemas";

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
  return refreshBoatJob((await scopedJob(user, jobId)).record);
}

export async function getEditPreview(user: User, jobId: string) {
  const { record, ownerId } = await scopedJob(user, jobId);
  const event = record.event;
  if (event.status === "completed" || event.status === "failed" || !event.preview || dataMode() !== "firebase") {
    throw new AppError(404, "A live preview is not available.");
  }
  return { preview: event.preview, url: await signedPreviewUrl(ownerId, jobId, event.preview, "GET") };
}

export async function getVideo(user: User, jobId: string) {
  const { record } = await scopedJob(user, jobId);
  const asset = await store().getAsset(jobId);
  if (record.event.status !== "completed" || !asset?.ready) throw new AppError(409, "The video is not ready.");
  return { asset, result: record.event.result, url: await signedMediaUrl(asset, "GET"), sourceAssetId: record.sourceAssetId };
}

const tolerance = 0.05;
type DispatchScheduler = (dispatch: () => Promise<void>) => void;

export async function completeUpload(user: User, assetId: string, scheduleDispatch: DispatchScheduler,
  input?: z.infer<typeof uploadCompletionInput>,
) {
  const asset = await store().getAsset(assetId);
  if (!asset || asset.kind === "output") throw new AppError(404, "Upload not found.");
  await requireProject(user, asset.projectId);
  const ready = await confirmUploaded(asset, user.id);
  if (!ready.ready) throw new AppError(409, "The upload has not reached storage yet.");
  const job = ready.kind === "footage" && autoEditUploads()
    ? await submitEdit(user, { projectId: ready.projectId, instructions: input?.instructions ?? "", useStyleLibrary: input?.useStyleLibrary }, {
        asset: ready, scheduleDispatch,
      })
    : undefined;
  return { asset: ready, job };
}

/** Every asset a plan uses must be a ready video in the project, and clips must fit inside it. */
async function planMedia(plan: EditPlan, assets: VideoAsset[]) {
  const used = new Map<string, VideoAsset>();
  const find = async (assetId: string, label: string) => {
    const asset = assets.find((candidate) => candidate.id === assetId);
    if (!asset) throw new AppError(400, `${label}: asset ${assetId} is not in this project. Call get_project for asset IDs.`);
    if (!asset.ready) throw new AppError(409, `${label}: asset ${assetId} has not finished uploading.`);
    used.set(asset.id, asset);
    return asset;
  };
  for (const [index, clip] of plan.clips.entries()) {
    const asset = await find(clip.assetId, `Clip ${index}`);
    const duration = asset.durationSeconds ?? (await store().getAnalysis(asset.id))?.durationSeconds;
    if (duration !== undefined && clip.out > duration + tolerance) {
      throw new AppError(400, `Clip ${index} ends at ${clip.out}s, but ${asset.filename} is ${duration}s long.`);
    }
  }
  if (plan.audio?.musicAssetId) await find(plan.audio.musicAssetId, "Music");
  return [...used.values()];
}

/**
 * Starts an edit. With `plan`, the worker renders it as written ("render" mode, cheaper). Without
 * one, the worker's agent plans the cut from the instructions ("autonomous" mode).
 */
export async function submitEdit(
  user: User,
  input: z.infer<typeof editInput> & { plan?: EditPlan },
  automatic?: { asset: VideoAsset; scheduleDispatch: DispatchScheduler },
) {
  const state = store();
  const jobId = automatic ? `upload-${automatic.asset.id}` : randomUUID();
  if (automatic) {
    const existing = await state.getJob(jobId);
    if (existing) return existing.record;
  }
  const { project, assets } = automatic
    ? { project: await requireProject(user, input.projectId), assets: [automatic.asset] }
    : await getProject(user, input.projectId);
  const creativeProfile = !automatic && project.creativeProfileId ? await state.getProfile(project.creativeProfileId) : undefined;
  await assertStyleAccess(user, creativeProfile);
  const mode: EditMode = input.plan ? "render" : "autonomous";
  let previous: Awaited<ReturnType<typeof getVideo>> | undefined;
  if (input.revisionOf) {
    previous = await getVideo(user, input.revisionOf);
    if (previous.asset.projectId !== project.id) throw new AppError(404, "Prior video version not found.");
  }
  const requestedSource = automatic?.asset.id ?? input.sourceAssetId ?? previous?.sourceAssetId;
  const allFootage = assets.filter((asset) => asset.ready && asset.kind === "footage");
  // B-roll is a clip saved with that role or one the studio shows as B-roll. It is cut in over the main clip,
  // so it never counts as the clip being edited unless it was chosen.
  const isBroll = (asset: VideoAsset) => asset.role === "broll" || Boolean(input.brollAssetIds?.includes(asset.id));
  const mainFootage = allFootage.some((asset) => !isBroll(asset)) ? allFootage.filter((asset) => !isBroll(asset)) : allFootage;
  const footage = requestedSource ? allFootage.filter((asset) => asset.id === requestedSource) : mainFootage;
  const broll = input.plan || automatic ? [] : allFootage
    .filter((asset) => isBroll(asset) && !footage.some((main) => main.id === asset.id))
    .slice(0, maxBrollClips);
  const sourceAssetId = requestedSource ?? (footage.length === 1 ? footage[0].id : undefined);
  const references = assets.filter((asset) => asset.ready && asset.kind === "reference");
  if (automatic) {
    const projectAssets = await state.listAssets(project.id);
    references.push(...projectAssets.filter((asset) => asset.ready && asset.kind === "reference"));
  }
  const planAssets = input.plan ? await planMedia(input.plan, assets) : [];
  if (!input.plan && !footage.length) {
    throw new AppError(409, requestedSource ? "This clip is no longer available in the project." : "Upload footage before starting an edit.");
  }
  if (!input.plan && editorMode() === "boat" && footage.length > 1) {
    throw new AppError(409, "Choose one clip to edit.");
  }
  // The creator's saved style library applies to every autonomous edit (including automatic upload
  // edits) unless they turn it off. Plan renders use only the clips their plan names.
  if (!input.plan && input.useStyleLibrary !== false) {
    const library = await libraryReferencesForEdit(user);
    references.push(...library);
  }
  const styleReferences = references.slice(0, maxStyleReferences);

  const callbackToken = randomBytes(32).toString("hex");
  const output: VideoAsset = {
    id: jobId, projectId: project.id, kind: "output", filename: "Edit.mp4",
    contentType: "video/mp4", objectKey: objectKeyFor(user.id, "output", jobId, "video/mp4"), ready: false,
  };
  const [footageUrls, referenceVideoUrls, outputUploadUrl, planUrls, previewUrls, brollUrls] = await Promise.all([
    Promise.all(footage.map((asset) => signedMediaUrl(asset, "GET"))),
    Promise.all(styleReferences.map((asset) => signedMediaUrl(asset, "GET"))),
    signedMediaUrl(output, "PUT"),
    Promise.all(planAssets.map(async (asset) => [asset.id, await signedMediaUrl(asset, "GET")] as const)),
    mode === "autonomous" && editorMode() === "boat" && dataMode() === "firebase"
      ? Promise.all([
          signedPreviewUrl(user.id, jobId, "source", "PUT"),
          signedPreviewUrl(user.id, jobId, "styled", "PUT"),
        ]).catch(() => undefined)
      : undefined,
    // The planner names clips by file name, so two clips never share one.
    Promise.all(broll.map(async (asset, index) => ({
      name: broll.slice(0, index).some((other) => other.filename === asset.filename) ? `${index + 1}-${asset.filename}` : asset.filename,
      url: await signedMediaUrl(asset, "GET"),
    }))),
  ]);
  const job: EditJob = {
    jobId, projectId: project.id, mode, plan: input.plan,
    mediaUrls: input.plan ? Object.fromEntries(planUrls) : undefined,
    footageUrls, referenceVideoUrls, brollUrls: brollUrls.length ? brollUrls : undefined,
    captionRevision: !input.plan && previous
      ? previous.result?.captions ? { plan: previous.result.captions.plan } : { videoUrl: previous.url }
      : undefined,
    instructions: input.instructions, script: input.script, researchContext: input.researchContext,
    creativeProfile, maxCredits: input.maxCredits, outputObjectKey: output.objectKey, outputUploadUrl,
    previewUploadUrls: previewUrls && { source: previewUrls[0], styled: previewUrls[1] },
    callbackUrl: appUrl(`/api/jobs/${jobId}/callback`), callbackToken,
  };
  const { credits } = estimateCost(mode);
  const timestamp = new Date().toISOString();
  const record: JobRecord = {
    id: jobId, projectId: project.id, sourceAssetId, revisionOf: input.revisionOf, credits, mode, plan: input.plan,
    event: { jobId, status: "queued", progress: 0 }, createdAt: timestamp, updatedAt: timestamp,
  };
  const stored = { record, ownerId: user.id, callbackHash: hash(callbackToken).toString("hex"), outputObjectKey: output.objectKey };
  if (automatic && !await state.createJob({ ...stored, record: { ...record, credits: 0 } })) {
    return (await scopedJob(user, jobId)).record;
  }

  let charged = false;
  try {
    record.creditTransactionId = await spendCredits(user, credits, input.maxCredits === undefined ? undefined : { maxCredits: input.maxCredits },
      jobId, automatic ? "Edit from uploaded footage" : mode === "render" ? "Render of an edit plan" : "Edit or revision");
    charged = true;
    await state.saveAsset(output, user.id);
    if (automatic) await state.updateJob(jobId, () => record);
    else await state.saveJob(stored);
  } catch (error) {
    if (automatic) {
      const message = error instanceof AppError ? error.message : "Could not prepare the editing job.";
      await state.updateJob(jobId, ({ record: current }) => ({
        ...current, credits: 0, event: { jobId, status: "failed", progress: 0, message }, updatedAt: new Date().toISOString(),
      }));
    }
    if (charged) await restoreCredits(user.id, credits, jobId, record.creditTransactionId);
    throw error;
  }

  async function dispatch() {
    let executionId: string;
    try {
      executionId = await startEditingJob(job);
    } catch (error) {
      console.error("Worker dispatch failed", jobId, error instanceof Error ? error.name : "Unknown error");
      await applyJobEvent(jobId, `Bearer ${callbackToken}`, { jobId, status: "failed", progress: 0, message: "Worker dispatch failed." });
      throw new AppError(503, "Could not dispatch the editing job.");
    }
    try {
      const { after } = await state.updateJob(jobId, ({ record: current }) => ({
        ...current, executionId, updatedAt: new Date().toISOString(),
      }));
      if (after && isTerminal(after.event.status)) await stopBoatExecution(executionId);
    } catch (error) {
      await stopBoatExecution(executionId);
      await applyJobEvent(jobId, `Bearer ${callbackToken}`, { jobId, status: "failed", progress: 0, message: "Could not record worker dispatch." });
      throw error;
    }
    return executionId;
  }

  if (automatic) {
    automatic.scheduleDispatch(async () => {
      try { await dispatch(); }
      catch (error) { console.error("Automatic edit dispatch failed", jobId, error instanceof Error ? error.name : "Unknown error"); }
    });
    return record;
  }
  record.executionId = await dispatch();
  return record;
}

const isTerminal = (status: JobEvent["status"]) => status === "completed" || status === "failed";
const boatChecks = new Map<string, Promise<JobRecord | undefined>>();

/** Boat callbacks drive progress. Poll Boat directly when an active job goes quiet. */
export async function refreshBoatJob(record: JobRecord): Promise<JobRecord> {
  if (!record.executionId?.startsWith("boat:") || isTerminal(record.event.status) ||
      Date.now() - Date.parse(record.updatedAt) < 30_000) return record;

  let check = boatChecks.get(record.id);
  if (!check) {
    check = reconcileBoatJob(record, record.executionId)
      .catch(() => undefined)
      .finally(() => {
        setTimeout(() => boatChecks.delete(record.id), 15_000).unref();
      });
    boatChecks.set(record.id, check);
  }
  return await check ?? record;
}

async function reconcileBoatJob(record: JobRecord, executionId: string) {
  const status = await inspectBoatExecution(executionId);
  if (!status) return;
  const job = await store().getJob(record.id);
  if (!job || job.record.executionId !== executionId || job.record.updatedAt !== record.updatedAt) return job?.record;
  let event: z.infer<typeof jobEventInput> | undefined;
  if (status.fallback) {
    const result = jobEventInput.safeParse(JSON.parse(status.fallback));
    if (result.success && result.data.jobId === record.id) event = result.data;
  }
  if (status.exited && (!event || !isTerminal(event.status))) {
    event = {
      jobId: record.id, status: "failed", progress: record.event.progress,
      message: status.message ?? "The editing machine stopped before the video was ready. Your clip is still uploaded.",
    };
  }
  const currentPreview = "preview" in record.event ? record.event.preview : undefined;
  if (!event || (!isTerminal(event.status) && event.progress === record.event.progress &&
    event.status === record.event.status && event.preview === currentPreview)) return;
  const after = await recordJobEvent(job, event, executionId);
  if (after && isTerminal(after.event.status)) await stopBoatExecution(executionId);
  return after;
}

export async function applyJobEvent(jobId: string, authorization: string | null, input: z.infer<typeof jobEventInput>) {
  const job = await store().getJob(jobId);
  const token = /^Bearer ([a-f0-9]{64})$/.exec(authorization ?? "")?.[1];
  if (!job || !token || !timingSafeEqual(hash(token), Buffer.from(job.callbackHash, "hex"))) {
    throw new AppError(401, "Invalid job callback credentials.");
  }
  if (input.jobId !== jobId) throw new AppError(400, "Callback job ID does not match.");
  const after = await recordJobEvent(job, input);
  if (after && isTerminal(after.event.status)) return after.executionId;
}

async function recordJobEvent(job: StoredJob, input: z.infer<typeof jobEventInput>, expectedExecutionId?: string) {
  if (isTerminal(job.record.event.status)) return;

  const state = store();
  const jobId = job.record.id;
  const { status, result, preview, ...eventFields } = input;
  if ((preview === "source" && status !== "transcribing") || (preview === "styled" && status !== "rendering")) {
    throw new AppError(400, "The preview does not match the job stage.");
  }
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
    if (expectedExecutionId && (record.executionId !== expectedExecutionId || record.updatedAt !== job.record.updatedAt)) return undefined;
    if (status !== "failed" && (
      input.progress < record.event.progress || jobStatuses.indexOf(status) < jobStatuses.indexOf(record.event.status)
    )) return undefined;
    const event: JobEvent = status === "completed"
      ? { ...eventFields, status, result: { ...result!, creativeProfile } }
      : status === "failed"
        ? { ...eventFields, status, progress: Math.max(input.progress, record.event.progress) }
        : { ...eventFields, status, preview: preview ?? ("preview" in record.event ? record.event.preview : undefined) };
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
    await restoreCredits(ownerId, after.credits, jobId, after.creditTransactionId);
  }
  return after;
}
