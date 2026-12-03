import { setTimeout as delay } from "node:timers/promises";
import type { EditJob, JobEvent } from "../types";

export async function postJobEvent(job: EditJob, event: JobEvent) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await fetch(job.callbackUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${job.callbackToken}` },
      body: JSON.stringify(event),
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    }).catch(() => undefined);
    if (response?.ok) return;
    if (response && response.status < 500 && response.status !== 429) break;
    if (attempt < 2) await delay(1000 * (attempt + 1));
  }
  throw new Error("Editing progress callback was rejected or unavailable.");
}
