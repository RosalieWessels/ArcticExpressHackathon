import { setTimeout as delay } from "node:timers/promises";
import type { EditJob, JobEvent } from "../types";

export async function postJobEvent(job: EditJob, event: JobEvent) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await fetch(job.callbackUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${job.callbackToken}` },
      body: JSON.stringify(event),
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    }).catch(() => undefined);
    if (response?.ok) return;
    if (response && response.status < 500) break;
    if (attempt < 2) await delay(250 * (attempt + 1));
  }
  throw new Error("Editing progress callback was rejected or unavailable.");
}
