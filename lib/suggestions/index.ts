import { randomUUID } from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import type { z } from "zod";
import { ownedAsset, startAnalysis } from "@/lib/analysis";
import { editorMode } from "@/lib/config";
import { estimateCost, restoreCredits, spendCredits } from "@/lib/creem/credits";
import { AppError } from "@/lib/http";
import { libraryId } from "@/lib/library";
import { store } from "@/lib/projects/store";
import { benchmarksFor } from "@/lib/suggestions/benchmarks";
import { checks } from "@/lib/suggestions/checks";
import { plainSummary, revisionBrief, runChecks, scoreFor } from "@/lib/suggestions/engine";
import { canMeasureOnServer, contactSheetOnServer, measureOnServer } from "@/lib/suggestions/measure";
import { buildSignals } from "@/lib/suggestions/signals";
import { synthesize } from "@/lib/suggestions/synthesize";
import type { suggestionsInput } from "@/lib/schemas";
import type { EditResult, MediaAnalysis, SuggestionReport, StyleFingerprint, User, VideoAsset } from "@/types";
import { hasAnthropicKey } from "@/lib/anthropic/keys";

/*
 * Suggestions: a review of a video built in four steps.
 *
 *   1. Measure  the file: the Boat worker's measurements of an edit, or FFmpeg on this server, or (demo only) mock numbers.
 *   2. Signals  join the measurements with what Atelier put in the edit (lib/suggestions/signals.ts).
 *   3. Checks   independent rules compare the signals with the benchmarks (lib/suggestions/checks, lib/suggestions/benchmarks.ts).
 *               Each finding has evidence, a moment and a fix that is either applied by a revision or done by hand.
 *   4. Write-up with ANTHROPIC_API_KEY, Claude makes the findings specific and ranks them (1 credit, returned on failure);
 *               without it, the findings are returned as the checks wrote them, for free.
 */

const analysisWaitMs = 15_000;
const pollMs = 500;

const notMeasured = "Atelier hasn't measured this video, so it can't be reviewed yet. Versions edited from now on are measured "
  + "when they render: make a revision of this one to review it.";

/* ---------- Step 1: measurements ---------- */

/** Whether a review can run on this video now, why not, and what it will cost. Spends nothing. */
export async function suggestionsAvailability(user: User, assetId: string): Promise<{ available: boolean; reason?: string; credits: number }> {
  const asset = await ownedAsset(user, assetId);
  const credits = hasAnthropicKey() ? estimateCost("suggestions").credits : 0;
  if (!asset.ready) return { available: false, reason: "This video has not finished uploading or rendering.", credits };
  const analysis = await store().getAnalysis(assetId);
  if (analysis?.status === "ready" && analysis.source !== "mock") return { available: true, credits };
  if (await canMeasureOnServer()) return { available: true, credits };
  if (analysis?.status === "ready" || analysis?.status === "pending") return { available: true, credits };
  // Mock mode measures on demand with demo numbers (one analyze credit).
  if (editorMode() === "mock") return { available: true, credits: credits + estimateCost("analyze").credits };
  return { available: false, reason: notMeasured, credits };
}

/**
 * Real measurements first: the worker's, then FFmpeg on this server (saved, so the next review reuses them).
 * Demo numbers only when nothing can measure the file.
 */
async function readyAnalysis(user: User, asset: VideoAsset): Promise<MediaAnalysis> {
  if (!asset.ready) throw new AppError(409, "This video has not finished uploading or rendering.");
  let analysis = await store().getAnalysis(asset.id);
  if (analysis?.status === "ready" && analysis.source !== "mock") return analysis;

  if (await canMeasureOnServer()) {
    try {
      const now = new Date().toISOString();
      const measured: MediaAnalysis = {
        assetId: asset.id, projectId: asset.projectId, status: "ready", source: "server",
        ...(await measureOnServer(asset)), createdAt: analysis?.createdAt ?? now, updatedAt: now,
      };
      await store().saveAnalysis(measured);
      return measured;
    } catch (error) {
      console.error("Server measurement failed:", error instanceof Error ? error.message : error);
    }
  }

  if (!analysis || analysis.status === "failed") {
    if (editorMode() !== "mock") throw new AppError(409, notMeasured);
    const inLibrary = asset.projectId === libraryId(user.id);
    await startAnalysis(user, { projectId: inLibrary ? undefined : asset.projectId, assetIds: [asset.id] });
  }
  const deadline = Date.now() + analysisWaitMs;
  for (;;) {
    analysis = await store().getAnalysis(asset.id);
    if (analysis?.status === "ready") return analysis;
    if (analysis?.status === "failed") throw new AppError(502, "Analysis of this video failed, so there is nothing to review yet.");
    if (Date.now() > deadline) throw new AppError(409, "The video is still being analyzed. Try again in a few seconds.");
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }
}

/* ---------- Step 2: context ---------- */

/** The version's edit result (its plan), the project's B-roll and the creator's saved style. */
async function editContext(asset: VideoAsset): Promise<{ result?: EditResult; brollAvailable: number; style?: StyleFingerprint }> {
  const [job, project, assets] = await Promise.all([
    asset.kind === "output" ? store().getJob(asset.id) : undefined,
    store().getProject(asset.projectId),
    store().listAssets(asset.projectId),
  ]);
  const event = job?.record.event;
  const result = event?.status === "completed" ? event.result : undefined;
  const brollAvailable = assets.filter((item) => item.kind === "footage" && item.role === "broll" && item.ready).length;
  const style = project?.creativeProfileId ? (await store().getProfile(project.creativeProfileId))?.style : undefined;
  return { result, brollAvailable, style };
}

/* ---------- Entry point ---------- */

/**
 * Reviews one video the creator owns. A write-up by Claude costs one credit, returned if Claude fails;
 * the checks alone are free.
 */
export async function suggestionsFor(user: User, input: z.infer<typeof suggestionsInput>): Promise<SuggestionReport> {
  const asset = await ownedAsset(user, input.assetId);
  const analysis = await readyAnalysis(user, asset);
  const context = await editContext(asset);
  const signals = buildSignals({ asset, analysis, ...context });
  const { values: benchmarks, personal } = benchmarksFor(context.style);
  const { findings, strengths, skipped } = runChecks(checks, { signals, benchmarks, personal });

  let write = {
    suggestions: findings, strengths,
    ...plainSummary(findings, strengths, scoreFor(findings)),
  };
  let credits = 0;
  const useClaude = hasAnthropicKey();
  if (useClaude) {
    credits = estimateCost("suggestions").credits;
    const reference = `suggestions-${randomUUID()}`;
    const transactionId = await spendCredits(user, credits, undefined, reference, "Review of a video");
    try {
      const contactSheet = await contactSheetOnServer(asset, signals.durationSeconds);
      const written = await synthesize({ findings, strengths, signals, contactSheet });
      write = { ...written, strengths: written.strengths.length ? written.strengths : strengths, headline: written.headline || write.headline, voiceover: written.voiceover || write.voiceover };
    } catch (error) {
      await restoreCredits(user.id, credits, reference, transactionId);
      if (error instanceof AppError) throw error;
      console.error("Review write-up failed:", error instanceof Anthropic.APIError ? `${error.status} ${error.name}` : error instanceof Error ? error.name : error);
      throw new AppError(502, "Claude could not write the review. Your credit was returned.");
    }
  }

  return {
    assetId: asset.id, source: useClaude ? "claude" : "rules", analysisSource: analysis.source,
    headline: write.headline, score: scoreFor(findings), suggestions: write.suggestions, strengths: write.strengths,
    fixInstructions: revisionBrief(write.suggestions), voiceover: write.voiceover,
    coverage: { measuredBy: analysis.source, transcript: signals.transcribed, editPlan: Boolean(signals.edit), skipped },
    credits, createdAt: new Date().toISOString(),
  };
}

export { revisionBrief } from "@/lib/suggestions/engine";
