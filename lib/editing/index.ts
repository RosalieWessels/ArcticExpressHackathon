import { editorMode } from "../config";
import type { EditJob } from "../../types";
import { startBoatEditingJob } from "./boat";
import { startMockEditingJob } from "./mock";

export async function startEditingJob(job: EditJob): Promise<string> {
  return editorMode() === "mock" ? startMockEditingJob(job) : startBoatEditingJob(job);
}
