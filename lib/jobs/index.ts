import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import type { z } from "zod";
import { appUrl, dataMode, editorMode } from "@/lib/config";
import { estimateCost, restoreCredits, spendCredits } from "@/lib/creem/credits";
import { requirePurchase } from "@/lib/creem/paywall";
import { startEditingJob } from "@/lib/editing";
import { inspectBoatExecution, stopBoatExecution } from "@/lib/editing/boat";
import { AppError } from "@/lib/http";
import { libraryReferencesForEdit, styleEvidenceForEdit } from "@/lib/library";
import { getProject, requireProject } from "@/lib/projects";
import { store, type StoredJob } from "@/lib/projects/store";
import { confirmUploaded, objectKeyFor, signedLogUrl, signedMediaUrl, signedPreviewUrl, workerUrlLifetimeMs } from "@/lib/storage";
import { maxBrollClips, maxOverlayImages, maxStyleReferences } from "@/worker/caption-plan";
import {
  jobStatuses, type CreativeProfile, type EditJob, type EditMode, type EditPlan, type EditResult, type JobEvent, type JobRecord, type User, type VideoAsset,
} from "@/types";
import { jobEventInput, measuredVideoInput } from "@/lib/schemas";
import type { editInput } from "@/lib/schemas";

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
  return { asset, result: record.event.result, url: await signedMediaUrl(asset, "GET"), sourceAssetId: record.sourceAssetId, timeline: record.timeline };
}

const tolerance = 0.05;

/** Every asset a plan uses must be a ready video in the project, and clips must fit inside it. */
async function planMedia(plan: EditPlan, assets: VideoAsset[]) {
  const used = new Map<string, VideoAsset>();
  const find = async (assetId: string, label: string) => {
    const asset = assets.find((candidate) => candidate.id === assetId);
    if (!asset) throw new AppError(400, `${label}: asset ${assetId} is not in this project. Call get_project for asset IDs.`);
    if (asset.kind === "image") throw new AppError(400, `${label}: choose a video asset for this plan.`);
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
) {
  await requirePurchase(user);
  const state = store();
  const jobId = randomUUID();
  const { project, assets } = await getProject(user, input.projectId);
  const creativeProfile = project.creativeProfileId ? await state.getProfile(project.creativeProfileId) : undefined;
  const mode: EditMode = input.plan ? "render" : "autonomous";
  let previous: Awaited<ReturnType<typeof getVideo>> | undefined;
  if (input.revisionOf) {
    previous = await getVideo(user, input.revisionOf);
    if (previous.asset.projectId !== project.id) throw new AppError(404, "Prior video version not found.");
  }
  const requestedSource = input.sourceAssetId ?? previous?.sourceAssetId;
  const allFootage = assets.filter((asset) => asset.ready && asset.kind === "footage");
  const timeline = input.plan ? undefined : input.timeline ?? (input.sourceAssetId ? undefined : previous?.timeline);
  const footageById = new Map(allFootage.map((asset) => [asset.id, asset]));
  const timelineAssets = (ids: string[]) => ids.map((id) => {
    const asset = footageById.get(id);
    if (!asset) throw new AppError(409, "A video in this timeline is no longer available in the project.");
    return asset;
  });
  // B-roll is a clip saved with that role or one the studio shows as B-roll. It is cut in over the main clip,
  // so it never counts as the clip being edited unless it was chosen.
  const isBroll = (asset: VideoAsset) => asset.role === "broll" || Boolean(input.brollAssetIds?.includes(asset.id));
  const mainFootage = allFootage.some((asset) => !isBroll(asset)) ? allFootage.filter((asset) => !isBroll(asset)) : allFootage;
  const footage = timeline ? timelineAssets(timeline.clipAssetIds)
    : requestedSource ? allFootage.filter((asset) => asset.id === requestedSource) : mainFootage;
  const broll = timeline ? timelineAssets(timeline.brollAssetIds) : input.plan ? [] : allFootage
    .filter((asset) => isBroll(asset) && !footage.some((main) => main.id === asset.id))
    .slice(0, maxBrollClips);
  const sourceAssetId = timeline ? (footage.length === 1 ? footage[0].id : undefined)
    : requestedSource ?? (footage.length === 1 ? footage[0].id : undefined);
  const planAssets = input.plan ? await planMedia(input.plan, assets) : [];
  if (!input.plan && !footage.length) {
    throw new AppError(409, requestedSource ? "This clip is no longer available in the project." : "Upload footage before starting an edit.");
  }
  if (!input.plan && !timeline && editorMode() === "boat" && footage.length > 1) {
    throw new AppError(409, "Choose one clip to edit.");
  }
  // The creator's saved style library applies to autonomous edits unless they turn it off.
  // Plan renders use only the clips their plan names.
  const projectStyle = !input.plan
    ? await styleEvidenceForEdit(assets.filter((asset) => asset.kind === "reference"), maxStyleReferences, maxStyleReferences)
    : undefined;
  const styleReferences = projectStyle?.raw ?? [];
  const projectVisuals = styleReferences.length + (projectStyle?.evidence?.examples.length ?? 0);
  const library = !input.plan && input.useStyleLibrary !== false
    ? await libraryReferencesForEdit(user, maxStyleReferences - projectVisuals)
    : undefined;
  if (library) styleReferences.push(...library.raw);
  const previousImages = new Set(previous?.result?.captions?.plan.pictures.map(({ assetId }) => assetId) ?? []);
  const images = input.plan ? [] : assets.filter((asset) => asset.ready && asset.kind === "image")
    .sort((a, b) => Number(previousImages.has(b.id)) - Number(previousImages.has(a.id)) ||
      (b.createdAt ?? "").localeCompare(a.createdAt ?? ""))
    .slice(0, maxOverlayImages);

  const callbackToken = randomBytes(32).toString("hex");
  const output: VideoAsset = {
    id: jobId, projectId: project.id, kind: "output", filename: "Edit.mp4",
    contentType: "video/mp4", objectKey: objectKeyFor(user.id, "output", jobId, "video/mp4"), ready: false,
  };
  // The worker uses these for the whole edit, the output upload last of all.
  const forWorker = { lifetimeMs: workerUrlLifetimeMs };
  const [footageUrls, referenceVideoUrls, outputUploadUrl, planUrls, previewUrls, brollUrls, imageUrls, logUploadUrl] = await Promise.all([
    Promise.all(footage.map((asset) => signedMediaUrl(asset, "GET", forWorker))),
    Promise.all(styleReferences.map((asset) => signedMediaUrl(asset, "GET", forWorker))),
    signedMediaUrl(output, "PUT", forWorker),
    Promise.all(planAssets.map(async (asset) => [asset.id, await signedMediaUrl(asset, "GET", forWorker)] as const)),
    mode === "autonomous" && editorMode() === "boat" && dataMode() === "firebase"
      ? Promise.all([
          signedPreviewUrl(user.id, jobId, "source", "PUT"),
          signedPreviewUrl(user.id, jobId, "styled", "PUT"),
        ]).catch(() => undefined)
      : undefined,
    // The planner names clips by file name, so two clips never share one.
    Promise.all(broll.map(async (asset, index) => ({
      name: broll.slice(0, index).some((other) => other.filename === asset.filename) ? `${index + 1}-${asset.filename}` : asset.filename,
      url: await signedMediaUrl(asset, "GET", forWorker),
    }))),
    Promise.all(images.map(async (asset) => ({
      id: asset.id, name: asset.filename, url: await signedMediaUrl(asset, "GET", forWorker),
    }))),
    // The worker's log, so a failed edit can be read after its VM is gone (Storage only: memory mode has no bucket).
    editorMode() === "boat" && dataMode() === "firebase" ? signedLogUrl(user.id, jobId, "PUT").catch(() => undefined) : undefined,
  ]);
  const job: EditJob = {
    jobId, projectId: project.id, mode, plan: input.plan,
    mediaUrls: input.plan ? Object.fromEntries(planUrls) : undefined,
    footageUrls, referenceVideoUrls, brollUrls: brollUrls.length ? brollUrls : undefined,
    projectStyle: projectStyle?.evidence,
    libraryStyle: library?.evidence,
    imageUrls: imageUrls.length ? imageUrls : undefined,
    captionRevision: !input.plan && previous
      ? previous.result?.composition ? { videoUrl: previous.url, composition: previous.result.composition }
        : previous.result?.captions ? { plan: previous.result.captions.plan } : { videoUrl: previous.url }
      : undefined,
    instructions: input.instructions, script: input.script, researchContext: input.researchContext,
    creativeProfile, maxCredits: input.maxCredits, outputObjectKey: output.objectKey, outputUploadUrl,
    previewUploadUrls: previewUrls && { source: previewUrls[0], styled: previewUrls[1] },
    logUploadUrl,
    callbackUrl: appUrl(`/api/jobs/${jobId}/callback`), callbackToken,
  };
  const { credits } = estimateCost(mode);
  const timestamp = new Date().toISOString();
  const record: JobRecord = {
    id: jobId, projectId: project.id, sourceAssetId, timeline, revisionOf: input.revisionOf, credits, mode, plan: input.plan,
    event: { jobId, status: "queued", progress: 0 }, createdAt: timestamp, updatedAt: timestamp,
  };
  const stored = { record, ownerId: user.id, callbackHash: hash(callbackToken).toString("hex"), outputObjectKey: output.objectKey };
  let charged = false;
  try {
    record.creditTransactionId = await spendCredits(user, credits, input.maxCredits === undefined ? undefined : { maxCredits: input.maxCredits },
      jobId, mode === "render" ? "Render of an edit plan" : "Edit or revision");
    charged = true;
    await state.saveAsset(output, user.id);
    await state.saveJob(stored);
  } catch (error) {
    if (charged) await restoreCredits(user.id, credits, jobId, record.creditTransactionId);
    throw error;
  }

  async function dispatch() {
    let executionId: string;
    try {
      executionId = await startEditingJob(job);
    } catch (error) {
      console.error("Worker dispatch failed", jobId, error instanceof Error ? `${error.name}: ${error.message}` : "Unknown error");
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
  const { status, result: reported, preview, ...eventFields } = input;
  // The worker's measurements become the version's analysis (for suggestions); they are not kept on the job event.
  const result = reported && { ...reported };
  if (result) delete result.analysis;
  const measured = status === "completed" && reported?.analysis !== undefined ? measuredVideoInput.safeParse(reported.analysis) : undefined;
  if (measured && !measured.success) console.warn(`Job ${job.record.id}: ignored invalid measurements from the worker.`);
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
      ? { ...eventFields, status, result: { ...result!, creativeProfile } as EditResult }
      : status === "failed"
        ? { ...eventFields, status, progress: Math.max(input.progress, record.event.progress) }
        : { ...eventFields, status, preview: preview ?? ("preview" in record.event ? record.event.preview : undefined) };
    return { ...record, event, updatedAt: new Date().toISOString() };
  });
  if (!after) return;

  // Side effects run once: only the request that moved the job to a terminal state gets here.
  if (status === "completed") {
    const now = new Date().toISOString();
    await Promise.all([
      creativeProfile && state.saveProfile(creativeProfile),
      state.saveAsset({ ...output!, durationSeconds: result!.durationSeconds }, ownerId),
      measured?.success && state.saveAnalysis({
        ...measured.data, assetId: jobId, projectId: output!.projectId, status: "ready", source: "worker", createdAt: now, updatedAt: now,
      }),
    ]);
  } else if (status === "failed") {
    await restoreCredits(ownerId, after.credits, jobId, after.creditTransactionId);
  }
  return after;
}
