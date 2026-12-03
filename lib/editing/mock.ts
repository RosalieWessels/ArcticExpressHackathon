import { randomUUID } from "node:crypto";
import { postJobEvent } from "../../worker/callback";
import { runMockWorker, uploadMockVideo } from "../../worker/mock";
import type { EditJob } from "../../types";

export async function startMockEditingJob(job: EditJob): Promise<string> {
  const executionId = `mock-${randomUUID()}`;
  void runMockWorker(job, (event) => postJobEvent(job, event), uploadMockVideo)
    .catch(() => console.error("Mock worker failed for job", job.jobId));
  return executionId;
}
