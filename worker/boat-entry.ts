import { mkdtemp, readFile, rm, unlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { EditJob, EditPreview, JobEvent, JobStatus } from "../types";
import { renderBaseline } from "./baseline.ts";
import { postJobEvent } from "./callback.ts";
import { startJobLog } from "./job-log.ts";
import type { EditPlanner } from "./claude-code.ts";
import { runClaudePreview } from "./claude-preview.ts";
import { measureVideo } from "./measure.ts";
import { downloadMedia, uploadMedia } from "./media.ts";
import { jobSeconds, maxEditSeconds, renderCaptionedEdit, runReferencePreview } from "./reference-preview.ts";
import { downloadTimeline } from "./timeline.ts";
import { runReferenceTask } from "./reference-task.ts";

async function runJob(jobPath: string) {
  const text = await readFile(jobPath, "utf8");
  await unlink(jobPath);
  const { styleApiKey, planner, previewUploadUrls, logUploadUrl, ...job }: EditJob & { styleApiKey?: string; planner?: EditPlanner } = JSON.parse(text);
  // Everything printed from here on is also kept in Firebase Storage, for admins to read after the VM is gone.
  const log = logUploadUrl ? startJobLog(logUploadUrl) : undefined;
  console.log(`Edit job ${job.jobId} (${job.mode}${planner ? `, ${planner}` : ""}). Instructions: ${JSON.stringify(job.instructions).slice(0, 2000)}`);
  let progress = 0;
  const publishEvent = async (event: JobEvent) => {
    try {
      await postJobEvent(job, event, 1);
    } catch {
      // Studio can recover this event through Boat's authenticated command-status API.
      console.log(`Studio job event: ${JSON.stringify(event)}`);
    }
  };
  const report = async (status: Exclude<JobStatus, "completed" | "failed" | "queued">, percent: number, message: string, preview?: EditPreview) => {
    await publishEvent({ jobId: job.jobId, status, progress: percent, message, preview });
    progress = percent;
  };
  const workspace = await mkdtemp(join(process.cwd(), ".edit-"));
  try {
    const output = join(workspace, "result.mp4");
    await report("initializing", 10, "Preparing the source timeline.");
    const input = await downloadTimeline(job.footageUrls, workspace, maxEditSeconds);
    const stages = {
      transcribing: [25, "Transcribing speech and tracking the face."],
      editing: [50, planner === "claude-code" ? "Claude Code is editing the video to match your references." : "Planning the edit with Claude."],
      rendering: [65, "Rendering captions with HyperFrames."],
    } as const;
    const { words, ...result } = await renderCaptionedEdit(input, output, (stage) => {
      const [percent, message] = stages[stage];
      return report(stage, percent, message);
    }, {
      // Counted from this process's start: the timeline download above already used some of the VM's time.
      deadline: Date.now() - process.uptime() * 1000 + jobSeconds * 1000,
      apiKey: styleApiKey, planner, instructions: job.instructions, referenceUrls: job.referenceVideoUrls, fingerprint: job.creativeProfile?.style,
      projectStyle: job.projectStyle, libraryStyle: job.libraryStyle,
      revision: job.captionRevision, broll: job.brollUrls, images: job.imageUrls,
    }, previewUploadUrls && (async (preview, jpeg) => {
      await uploadMedia(previewUploadUrls[preview], jpeg, "PUT", "image/jpeg", 8000);
      const status = preview === "source" ? "transcribing" : "rendering";
      const [percent, message] = stages[status];
      await report(status, percent, message, preview);
    }));
    await report("uploading", 90, "Uploading the rendered preview.");
    // Measure while the upload runs, so the studio can suggest improvements to this version. A failed measurement never fails the edit.
    const [analysis] = await Promise.all([
      measureVideo(output, words).catch((error: unknown) => {
        console.warn(`Could not measure the edit: ${error instanceof Error ? error.message : "unknown error"}`);
        return undefined;
      }),
      uploadMedia(job.outputUploadUrl, output, "PUT", "video/mp4"),
    ]);
    const completed: JobEvent = {
      jobId: job.jobId, status: "completed", progress: 100,
      result: { ...result, jobId: job.jobId, outputObjectKey: job.outputObjectKey, ...(analysis && { analysis }) },
    };
    console.log("Edit completed.");
    await log?.close();
    await publishEvent(completed);
  } catch (error) {
    // The Boat log is the only place the real cause shows up; signed URLs are redacted.
    console.error(`Edit failed: ${(error instanceof Error ? error.stack ?? error.message : String(error)).replace(/https?:\/\/\S+/g, "[URL]").slice(0, 2000)}`);
    const message = error instanceof Error && /^(Could not analyze|The revision produced|Claude |Captioned edits|Timeline clips)/.test(error.message)
      ? error.message : "The Boat editor could not finish this edit.";
    await log?.close();
    await publishEvent({
      jobId: job.jobId, status: "failed", progress, message,
    });
    throw new Error("Boat edit failed.");
  } finally {
    await log?.close();
    await rm(workspace, { recursive: true, force: true });
  }
}

async function main() {
  const [mode, input, output, option] = process.argv.slice(2);
  if (mode === "reference-task" && input) {
    await runReferenceTask(input);
    return;
  }
  const preset = option === "animate" ? "animate" : "baseline";
  if (mode === "claude-preview" && input && output) {
    const envelope = await readFile(input, "utf8");
    await unlink(input);
    const { sourceUrl, apiKey }: { sourceUrl: string; apiKey: string } = JSON.parse(envelope);
    await runClaudePreview(sourceUrl, apiKey, resolve(output));
    return;
  }
  if (mode === "reference-preview" && input && output) {
    const envelope = await readFile(input, "utf8");
    await unlink(input);
    const { sourceUrl, referenceUrl, apiKey, planner }: { sourceUrl: string; referenceUrl: string; apiKey: string; planner?: EditPlanner } = JSON.parse(envelope);
    try {
      await runReferencePreview(sourceUrl, referenceUrl, apiKey, resolve(output), planner);
    } catch (error) {
      const details = error as { stderr?: string; message?: string };
      const message = details.stderr?.trim().split("\n").slice(-6).join(" ") || details.message || "Unknown error";
      console.error(`Reference preview failed: ${message.replace(/https?:\/\/\S+/g, "[URL]").slice(0, 800)}`);
      process.exitCode = 1;
    }
    return;
  }
  if (mode === "file" && input && output) {
    const durationSeconds = await renderBaseline(resolve(input), resolve(output), preset);
    console.log(`Rendered ${durationSeconds.toFixed(2)} seconds.`);
    return;
  }
  if (mode === "fetch-file" && input && output) {
    const url = (await readFile(input, "utf8")).trim();
    await unlink(input);
    const workspace = await mkdtemp(join(process.cwd(), ".source-"));
    try {
      const source = join(workspace, "source");
      await downloadMedia(url, source);
      const durationSeconds = await renderBaseline(source, resolve(output), preset);
      console.log(`Rendered ${durationSeconds.toFixed(2)} seconds.`);
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
    return;
  }
  if (mode === "job" && input && !output) {
    await runJob(input);
    return;
  }
  throw new Error("Expected 'file', 'fetch-file', 'claude-preview', 'reference-preview', or 'job' mode.");
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "";
  const safeError = /^(Claude |FFmpeg could not|Media download failed|Could not sample|Face detection|Editing progress callback)/.test(message);
  console.error(safeError ? message : "Editing failed. Check the input and confirm Node.js, FFmpeg, and FFprobe are available.");
  process.exitCode = 1;
});
