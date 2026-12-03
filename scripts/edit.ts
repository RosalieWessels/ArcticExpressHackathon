import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { startEditingJob } from "../lib/editing";
import { runMockWorker } from "../worker/mock";
import type { EditJob } from "../types";

async function main() {
  const [jobFile] = process.argv.slice(2);
  if (jobFile) {
    const job: EditJob = JSON.parse(await readFile(jobFile, "utf8"));
    console.log("Execution accepted:", await startEditingJob(job));
    return;
  }

  const job: EditJob = {
    jobId: randomUUID(),
    projectId: "local-demo",
    mode: "autonomous",
    footageUrls: [],
    referenceVideoUrls: [],
    instructions: "Demonstrate the worker's progress and result contract.",
    outputObjectKey: "demo/sample.mp4",
    outputUploadUrl: "https://example.invalid/output",
    callbackUrl: "https://example.invalid/callback",
    callbackToken: "local-demo-token",
  };
  await runMockWorker(job, async (event) => console.log(JSON.stringify(event)), uploadFixture, 120);
}

async function uploadFixture() {
  // Read the same fixture used for HTTP uploads. Local mode has no network dependency.
  await readFile("public/demo/sample.mp4");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Editing script failed.");
  process.exitCode = 1;
});
