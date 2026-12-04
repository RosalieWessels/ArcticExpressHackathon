import { access } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

export const runtimeHome = join(homedir(), ".local", "share", "atelier-worker", "v1");

export const hasPreparedRuntime = () => access(join(runtimeHome, "ready")).then(() => true, () => false);
