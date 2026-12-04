import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { z } from "zod";
import { editorMode } from "@/lib/config";
import { estimateCost, spendCredits } from "@/lib/creem/credits";
import { AppError } from "@/lib/http";
import { libraryId, listStyleLibrary } from "@/lib/library";
import { getProject, requireProject } from "@/lib/projects";
import { sampleObjectKey, store } from "@/lib/projects/store";
import type { analyzeInput } from "@/lib/schemas";
import type { MediaAnalysis, User, VideoAsset } from "@/types";

/*
 * Media analysis: shots, pacing, transcript, loudness and a contact sheet per video. Claude reads it
 * to learn a creator's style from reference videos and to plan a cut of their footage.
 *
 * The Boat worker will measure these with FFmpeg scene detection, EBU R128 loudness and
 * Faster-Whisper (Rosalie). Until then the mock worker below makes up plausible numbers, marks them
 * `source: "mock"`, and returns a real contact sheet rendered from the sample video.
 */

/** Contact sheet of public/demo/sample.mp4: 8 frames at 2 fps, tiled 4×2 (made with FFmpeg). */
export const demoContactSheet = "/demo/contact-sheet.jpg";
const mockDelayMs = 1500;

export async function ownedAsset(user: User, assetId: string) {
  const asset = await store().getAsset(assetId);
  if (!asset) throw new AppError(404, "Asset not found.");
  // Style library videos belong to the creator's account rather than a project.
  if (asset.projectId !== libraryId(user.id)) await requireProject(user, asset.projectId);
  return asset;
}

/**
 * Starts analysis of up to 10 ready videos from a project and the creator's style library, so Claude
 * can learn a style from saved reels. Already analyzed videos are skipped and not charged.
 */
export async function startAnalysis(user: User, input: z.infer<typeof analyzeInput>) {
  const [project, library] = await Promise.all([
    input.projectId ? getProject(user, input.projectId) : undefined, listStyleLibrary(user),
  ]);
  const assets = [...(project?.assets ?? []), ...library];
  const chosen = [...new Set(input.assetIds)].map((assetId) => {
    const asset = assets.find((candidate) => candidate.id === assetId);
    if (!asset) throw new AppError(404, `Asset ${assetId} is not in ${input.projectId ? "this project or " : ""}your style library.`);
    if (!asset.ready) throw new AppError(409, `Asset ${assetId} has not finished uploading.`);
    return asset;
  });
  const existing = await Promise.all(chosen.map((asset) => store().getAnalysis(asset.id)));
  const todo = chosen.filter((_, index) => !existing[index] || existing[index]!.status === "failed");
  const skipped = chosen.filter((asset) => !todo.includes(asset)).map((asset) => asset.id);
  if (!todo.length) return { batchId: null, credits: 0, started: [], skipped, next: "All of these are analyzed already. Call get_analysis." };
  if (editorMode() !== "mock") {
    throw new AppError(501, "Real media analysis runs in the Boat worker, which is not wired yet. Use EDITOR_MODE=mock.");
  }

  const batchId = randomUUID();
  const { credits } = estimateCost("analyze");
  await spendCredits(user, credits, undefined, `analysis-${batchId}`, `Analysis of ${todo.length} video${todo.length === 1 ? "" : "s"}`);
  const now = new Date().toISOString();
  await Promise.all(todo.map((asset) => store().saveAnalysis({
    assetId: asset.id, projectId: asset.projectId, status: "pending", source: "mock", createdAt: now, updatedAt: now,
  })));
  void completeMockAnalyses(todo).catch((error) => console.error("Mock analysis failed:", error instanceof Error ? error.message : error));
  return {
    batchId, credits, started: todo.map((asset) => asset.id), skipped,
    next: "Call get_analysis for each started asset in a few seconds.",
  };
}

export async function getAnalysis(user: User, assetId: string): Promise<MediaAnalysis> {
  await ownedAsset(user, assetId);
  const analysis = await store().getAnalysis(assetId);
  if (!analysis) {
    throw new AppError(404, editorMode() === "mock"
      ? "This video has not been analyzed. Call analyze_media first."
      : "This video has not been measured. Atelier measures each version it renders: pass a completed job ID.");
  }
  return analysis;
}

/** The contact sheet as base64 JPEG, when it is one of the bundled demo images. */
export async function contactSheetImage(analysis: Pick<MediaAnalysis, "contactSheet">) {
  if (analysis.contactSheet !== demoContactSheet) return undefined;
  return (await readFile(join(process.cwd(), "public", demoContactSheet))).toString("base64");
}

/* ---------- Mock worker ---------- */

async function completeMockAnalyses(assets: VideoAsset[]) {
  await new Promise((resolve) => setTimeout(resolve, mockDelayMs));
  for (const asset of assets) {
    const current = await store().getAnalysis(asset.id);
    if (current?.status !== "pending") continue;
    await store().saveAnalysis({ ...current, ...mockMeasurements(asset), status: "ready", updatedAt: new Date().toISOString() });
  }
}

/** A repeatable pseudo-random number in [0, 1) per asset and purpose, so the same video always gets the same numbers. */
function seeded(assetId: string, purpose: string) {
  return createHash("sha256").update(`${assetId}:${purpose}`).digest().readUInt32BE(0) / 2 ** 32;
}

const round = (value: number, places = 2) => Number(value.toFixed(places));

const referenceLines = [
  "Wait for it.", "This is the coldest morning of the year.", "Nobody tells you about the silence.",
  "Three things I learned out here.", "Watch until the end.", "Here's what happened next.",
];
const footageLines = [
  "Okay, we're rolling.", "The ice is cracking over there, listen.", "It's minus twenty-three this morning.",
  "Let's get closer to the water.", "That light is unreal right now.", "Alright, one more take.",
];

function mockMeasurements(asset: VideoAsset): Partial<MediaAnalysis> {
  const isSample = asset.objectKey === sampleObjectKey;
  const isReference = asset.kind === "reference";
  const durationSeconds = isSample ? 4 : asset.durationSeconds
    ?? round(isReference ? 14 + seeded(asset.id, "length") * 24 : 25 + seeded(asset.id, "length") * 65, 1);
  // Reels cut fast; raw footage holds long takes.
  const targetShot = isReference ? 0.8 + seeded(asset.id, "pace") * 1.6 : 3 + seeded(asset.id, "pace") * 5;
  const shots: { start: number; end: number }[] = [];
  for (let start = 0, index = 0; start < durationSeconds - 0.2; index += 1) {
    const length = targetShot * (0.6 + seeded(asset.id, `shot-${index}`) * 0.8);
    const end = Math.min(durationSeconds, start + length);
    shots.push({ start: round(start), end: round(end) });
    start = end;
  }
  const lines = isReference ? referenceLines : footageLines;
  const transcript = Array.from({ length: Math.min(4, Math.max(1, Math.floor(durationSeconds / 6))) }, (_, index) => {
    const start = round((durationSeconds / 4) * index + 0.3);
    return { start, end: round(Math.min(durationSeconds, start + 2.4)), text: lines[Math.floor(seeded(asset.id, `line-${index}`) * lines.length)] };
  });
  return {
    durationSeconds,
    width: isReference ? 1080 : 1920,
    height: isReference ? 1920 : 1080,
    shots,
    avgShotSeconds: round(durationSeconds / shots.length),
    cutsPerMinute: round(((shots.length - 1) / durationSeconds) * 60, 1),
    transcript,
    loudnessLufs: round(isReference ? -14 + seeded(asset.id, "loud") * 2 : -23 + seeded(asset.id, "loud") * 5, 1),
    contactSheet: demoContactSheet,
  };
}
