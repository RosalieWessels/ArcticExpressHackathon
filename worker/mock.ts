import { readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import type { EditJob, JobEvent } from "../types";

const steps = [
  ["initializing", 8, "Preparing the editing workspace"],
  ["analyzing", 22, "Reviewing footage and creative style"],
  ["transcribing", 38, "Transcribing the source footage"],
  ["editing", 58, "Assembling the cut"],
  ["rendering", 78, "Rendering the video"],
  ["uploading", 92, "Uploading the preview"],
] as const;

export async function runMockWorker(
  job: EditJob,
  report: (event: JobEvent) => Promise<void>,
  upload: (job: EditJob) => Promise<void>,
  stepDelayMs = 650,
) {
  let progress = 0;
  try {
    for (const [status, percent, message] of steps) {
      await delay(stepDelayMs);
      await report({ jobId: job.jobId, status, progress: percent, message });
      progress = percent;
    }
    await upload(job);
    await report({
      jobId: job.jobId,
      status: "completed",
      progress: 100,
      result: { jobId: job.jobId, outputObjectKey: job.outputObjectKey, durationSeconds: 4 },
    });
  } catch (error) {
    await report({ jobId: job.jobId, status: "failed", progress, message: "The mock worker could not finish the edit." });
    throw error;
  }
}

export async function uploadMockVideo(job: EditJob) {
  const content = await readFile("public/demo/sample.mp4");
  const response = await fetch(job.outputUploadUrl, {
    method: "PUT",
    headers: { "Content-Type": "video/mp4" },
    body: new Uint8Array(content),
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error("Mock video upload failed.");
}
