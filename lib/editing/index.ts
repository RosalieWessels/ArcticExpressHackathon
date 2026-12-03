import { mockMode } from "../config";
import type { EditJob } from "../../types";
import { startBoatEditingJob } from "./boat";
import { startMockEditingJob } from "./mock";

export async function startEditingJob(job: EditJob): Promise<string> {
  return mockMode() ? startMockEditingJob(job) : startBoatEditingJob(job);
}
