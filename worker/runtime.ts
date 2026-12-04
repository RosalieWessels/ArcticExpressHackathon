import { access } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * How long a Boat editing VM lives (its auto-stop TTL), shared by the app (lib/editing/boat.ts), the job's signed
 * media URLs (lib/storage) and the worker's time budget (worker/reference-preview.ts). The app stops the VM as soon
 * as the job reports done or failed, so this only bounds the slowest edits.
 */
export const vmSeconds = 60 * 60;

export const runtimeHome = join(homedir(), ".local", "share", "atelier-worker", "v1");

export const hasPreparedRuntime = () => access(join(runtimeHome, "ready")).then(() => true, () => false);
