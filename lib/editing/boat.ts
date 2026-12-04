import { randomUUID } from "node:crypto";
import { vmSeconds } from "@/worker/runtime";
import { link, lstat, mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { isIP } from "node:net";
import { dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { BoatApi, Configuration, CreateSandboxRequestTypeEnum, waitUntilReady, writeText } from "@boatdev/sdk";
import type { EditJob, ReferenceStyleEvidence } from "../../types";
import type { RenderPreset } from "../../worker/baseline";
import type { EditPlanner } from "../../worker/claude-code";
import type { ReferenceTask } from "../../worker/reference-task";
import { downloadMedia, uploadMedia } from "../../worker/media";
import { appNeedsTunnel, closeBoatTunnel, openBoatTunnel, tunnelTarget } from "./boat-tunnel";
import { workerKeys } from "@/lib/anthropic/keys";

const directory = "creator-studio";
const workerFiles = ["api-keys.ts", "baseline.ts", "beat-script.ts", "boat-entry.ts", "broll.ts", "callback.ts", "caption-plan.ts", "analysis.ts", "claude-code.ts", "claude-preview.ts", "creative-edit.ts", "layout-check.ts", "editing-rules.ts", "graphic-logos.ts", "graphics.ts", "job-log.ts", "measure.ts", "media.ts", "overlay-timeline.ts", "photo-cli.ts", "silence-cut.ts", "sound-effects.ts", "sfx-library.json", "pictures.ts", "prepare-runtime.sh", "reference-download.ts", "reference-preview.ts", "reference-task.ts", "runtime.ts", "timeline.ts", "skills/animate.md", "skills/creative-edit.md", "skills/motion-kit.js", "skills/reel-editing.md"] as const;
const ttlSeconds = vmSeconds;
const defaultWorkerSize = CreateSandboxRequestTypeEnum.Large;
const defaultWorkerSnapshot = "atelier-editor-v1-20261204072829";
const nodeCommand = "node --experimental-strip-types boat-entry.ts";

function boatPlanner(): EditPlanner {
  // Claude Code writes the whole edit by default; BOAT_EDIT_PLANNER=api plans it with one API request instead.
  const planner = process.env.BOAT_EDIT_PLANNER?.trim() || "claude-code";
  if (planner !== "api" && planner !== "claude-code") {
    throw new Error("BOAT_EDIT_PLANNER must be api or claude-code.");
  }
  return planner;
}

function boatClient(timeoutMs = 65_000) {
  const accessToken = process.env.BOAT_API_KEY;
  if (!accessToken) throw new Error("Set BOAT_API_KEY before running a Boat edit.");
  return new BoatApi(new Configuration({
    basePath: "https://boat.dev/api/v1",
    accessToken,
    fetchApi: (url, init) => fetch(url, { ...init, signal: init?.signal ?? AbortSignal.timeout(timeoutMs) }),
  }));
}

async function stopSandbox(api: BoatApi, sandboxId: string) {
  try {
    await api.stop({ sandboxId });
  } catch {
    console.error(`Boat sandbox ${sandboxId} could not be stopped. Check its status in Boat.`);
  }
}

export async function stopBoatExecution(executionId: string) {
  const match = /^boat:([^:]+):\d+$/.exec(executionId);
  if (!match) return;
  await stopSandbox(boatClient(), match[1]);
  await closeBoatTunnel(match[1]);
}

export async function inspectBoatExecution(executionId: string) {
  const match = /^boat:([^:]+):(\d+)$/.exec(executionId);
  if (!match) return;
  const [, sandboxId, processId] = match;
  const api = boatClient(4000);
  try {
    const command = await api.commandStatus({ sandboxId, processId: Number(processId) });
    const event = command.stdout?.split("\n").findLast((line) => line.startsWith("Studio job event: "));
    const fallback = event?.slice("Studio job event: ".length);
    if (fallback) return { fallback, exited: !command.running && command.status === "exited" };
    if (command.running || command.status !== "exited") return;
    if (command.oomKilled) return { exited: true, message: "The editing machine ran out of memory. Try a shorter clip." };
    if (command.stderr?.includes("Editing progress callback was rejected or unavailable.")) {
      return { exited: true, message: "The editing machine could not report progress. Your clip is still uploaded." };
    }
    return { exited: true };
  } catch {
    // The status call needs a live VM. Check whether the machine was stopped.
    const { sandbox } = await api.get({ sandboxId });
    if (["archived", "error", "cancelled"].includes(sandbox.state)) {
      return { exited: true };
    }
  }
}

async function prepareSandbox(api: BoatApi) {
  const requestedSize = process.env.BOAT_WORKER_SIZE?.trim() || defaultWorkerSize;
  const size = Object.values(CreateSandboxRequestTypeEnum).find((value) => value === requestedSize);
  if (!size) {
    throw new Error("BOAT_WORKER_SIZE must be small, default, large, or xlarge.");
  }
  const files = await Promise.all(workerFiles.map((name) =>
    readFile(join(process.cwd(), "worker", name), "utf8")));
  const snapshot = process.env.BOAT_WORKER_SNAPSHOT?.trim() || defaultWorkerSnapshot;
  const { sandbox } = await api.create({
    idempotencyKey: randomUUID(), type: size, ttlSeconds, noEnv: true,
    snapshots: false, visibility: "private", labels: { app: "creator-studio" },
    from: snapshot,
  });
  const sandboxId = sandbox.id;
  try {
    await waitUntilReady(api, sandboxId, { timeoutMs: 90_000 });
    const setup = await api.command({
      sandboxId,
      command: [
        "set -e",
        'runtime="$HOME/.local/share/atelier-worker/v1"',
        'test -f "$runtime/ready" && test -x "$runtime/claude/node_modules/.bin/claude" || exit 1',
        "node --experimental-strip-types -e 'void 0'",
        "command -v ffmpeg && command -v ffprobe && mkdir -m 700 creator-studio && mkdir -m 700 creator-studio/skills",
      ].join("\n"),
      timeoutSeconds: 180,
    });
    if (!("exitCode" in setup) || setup.exitCode !== 0) {
      throw new Error("The Boat snapshot is missing the preinstalled editing runtime. Rebuild it with worker/prepare-runtime.sh.");
    }
    await Promise.all(workerFiles.map((name, index) =>
      writeText(api, sandboxId, `${directory}/${name}`, files[index])));
    return sandboxId;
  } catch (error) {
    await stopSandbox(api, sandboxId);
    throw error;
  }
}

async function launch(api: BoatApi, sandboxId: string, args: string) {
  const started = await api.command({
    sandboxId, command: `${nodeCommand} ${args}`, cwd: directory, detached: true,
  });
  if (!("processId" in started) || !started.processId) throw new Error("Boat did not return a worker process ID.");
  return started.processId;
}

function requireRemoteUrl(rawUrl: string) {
  const url = new URL(rawUrl);
  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  if (url.protocol !== "https:" || url.username || url.password || hostname.endsWith(".localhost") ||
      !hostname.includes(".") || isIP(hostname.replace(/^\[|\]$/g, ""))) {
    throw new Error("Boat jobs require public HTTPS media and callback URLs.");
  }
}

export async function startBoatReferenceTask(task: ReferenceTask, register: (executionId: string) => Promise<boolean>) {
  const tunnel = appNeedsTunnel();
  const isLocalCallback = tunnel && new URL(task.callbackUrl).origin === tunnelTarget().appOrigin;
  if (!isLocalCallback) requireRemoteUrl(task.callbackUrl);
  for (const url of [task.sourceLink, task.inputUrl, task.videoUploadUrl, task.sheetUploadUrl]) {
    if (url) requireRemoteUrl(url);
  }
  const api = boatClient();
  const sandboxId = await prepareSandbox(api);
  try {
    if (!await register(`boat:${sandboxId}:0`)) throw new Error("Reference task is no longer active.");
    let callbackUrl = task.callbackUrl;
    if (isLocalCallback) {
      const original = new URL(callbackUrl);
      callbackUrl = `${await openBoatTunnel(api, sandboxId)}${original.pathname}${original.search}`;
    }
    await writeText(api, sandboxId, `${directory}/reference-task.json`, JSON.stringify({ ...task, callbackUrl }));
    await launch(api, sandboxId, "reference-task reference-task.json");
  } catch (error) {
    await stopSandbox(api, sandboxId);
    await closeBoatTunnel(sandboxId);
    throw error;
  }
}

export async function startBoatEditingJob(job: EditJob): Promise<string> {
  if (job.plan) throw new Error("Boat cannot render a custom EditPlan yet.");
  if (!job.footageUrls.length) {
    throw new Error("Boat edits require at least one footage clip.");
  }
  const planner = boatPlanner();
  const needsClaude = planner === "claude-code" || Boolean(job.instructions.trim() || job.referenceVideoUrls.length || job.projectStyle || job.libraryStyle || job.imageUrls?.length || job.creativeProfile?.style || job.captionRevision);
  // All of the deployment's keys, starting at a random one; the worker moves to the next when one fails.
  const styleApiKey = needsClaude ? workerKeys() : undefined;
  if (needsClaude && !styleApiKey) {
    throw new Error("Set ANTHROPIC_API_KEY or ANTHROPIC_API_KEYS to plan edits with Claude on Boat.");
  }
  // On a dev machine (APP_BASE_URL on localhost), the sandbox reaches the app's own URLs (callback,
  // and media in demo memory mode) through a reverse SSH tunnel instead of a public HTTPS address.
  const tunnel = appNeedsTunnel();
  const { appOrigin } = tunnelTarget();
  const isAppUrl = (url: string) => tunnel && new URL(url).origin === appOrigin;
  const previousCut = job.captionRevision && "videoUrl" in job.captionRevision ? job.captionRevision : undefined;
  const urls = [
    ...job.footageUrls, ...job.referenceVideoUrls, ...(job.brollUrls ?? []).map((clip) => clip.url),
    ...(job.imageUrls ?? []).map((image) => image.url), ...Object.values(job.previewUploadUrls ?? {}), job.outputUploadUrl, job.callbackUrl,
    ...(job.logUploadUrl ? [job.logUploadUrl] : []),
    ...(job.libraryStyle?.examples ?? []).map((example) => example.url),
    ...(job.projectStyle?.examples ?? []).map((example) => example.url),
    ...(previousCut ? [previousCut.videoUrl] : []),
  ];
  for (const url of urls) if (!isAppUrl(url)) requireRemoteUrl(url);
  const api = boatClient();
  const sandboxId = await prepareSandbox(api);
  try {
    let sent = job;
    if (urls.some(isAppUrl)) {
      const sandboxOrigin = await openBoatTunnel(api, sandboxId);
      const via = (url: string) => {
        if (!isAppUrl(url)) return url;
        const parsed = new URL(url);
        return `${sandboxOrigin}${parsed.pathname}${parsed.search}`;
      };
      const viaEvidence = (evidence?: ReferenceStyleEvidence) => evidence && {
        ...evidence,
        examples: evidence.examples.map((example) => ({ ...example, url: via(example.url), ...(example.overlayUrl && { overlayUrl: via(example.overlayUrl) }) })),
      };
      sent = {
        ...job, footageUrls: job.footageUrls.map(via), referenceVideoUrls: job.referenceVideoUrls.map(via),
        brollUrls: job.brollUrls?.map((clip) => ({ ...clip, url: via(clip.url) })),
        imageUrls: job.imageUrls?.map((image) => ({ ...image, url: via(image.url) })),
        projectStyle: viaEvidence(job.projectStyle),
        libraryStyle: viaEvidence(job.libraryStyle),
        captionRevision: previousCut ? { ...previousCut, videoUrl: via(previousCut.videoUrl) } : job.captionRevision,
        outputUploadUrl: via(job.outputUploadUrl), callbackUrl: via(job.callbackUrl),
        logUploadUrl: job.logUploadUrl && via(job.logUploadUrl),
        previewUploadUrls: job.previewUploadUrls && Object.fromEntries(
          Object.entries(job.previewUploadUrls).map(([kind, url]) => [kind, via(url)])) as EditJob["previewUploadUrls"],
      };
    }
    await writeText(api, sandboxId, `${directory}/job.json`, JSON.stringify({ ...sent, styleApiKey, planner }));
    const processId = await launch(api, sandboxId, "job job.json");
    return `boat:${sandboxId}:${processId}`;
  } catch (error) {
    await stopSandbox(api, sandboxId);
    await closeBoatTunnel(sandboxId);
    throw error;
  }
}

export async function runBoatFile(source: { path: string } | { url: string; referenceUrl?: string }, outputPath: string, preset: RenderPreset | "claude" = "baseline") {
  const output = resolve(outputPath);
  const planner = preset === "claude" && "url" in source && source.referenceUrl ? boatPlanner() : undefined;
  const claudeKey = preset === "claude" ? workerKeys() : undefined;
  if (preset === "claude" && (!claudeKey || !("url" in source))) {
    throw new Error("A Claude preview requires ANTHROPIC_API_KEY (or ANTHROPIC_API_KEYS) and an HTTPS input URL.");
  }
  if ("path" in source) {
    if (!(await stat(source.path)).isFile()) throw new Error("The input must be a video file.");
  } else {
    requireRemoteUrl(source.url);
    if (source.referenceUrl) {
      if (!claudeKey) throw new Error("A reference preview requires the Claude preset and ANTHROPIC_API_KEY (or ANTHROPIC_API_KEYS).");
      requireRemoteUrl(source.referenceUrl);
    }
  }
  const existingOutput = await lstat(output).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return undefined;
  });
  if (existingOutput) throw new Error("Choose a new output path. The worker does not overwrite existing files.");
  const api = boatClient();
  const workspace = await mkdtemp(join(dirname(output), ".boat-edit-"));
  try {
    const sandboxId = await prepareSandbox(api);
    try {
      console.log(`Boat sandbox: ${sandboxId}`);
      let args: string;
      if ("path" in source) {
        const upload = await api.createUploadUrl({ sandboxId, path: `${directory}/source.mp4` });
        await uploadMedia(upload.url, source.path, upload.method);
        args = "file source.mp4 result.mp4";
      } else if (claudeKey) {
        await writeText(api, sandboxId, `${directory}/preview.json`, JSON.stringify({ sourceUrl: source.url, apiKey: claudeKey, referenceUrl: source.referenceUrl, planner }));
        args = source.referenceUrl ? "reference-preview preview.json result.mp4" : "claude-preview preview.json result.mp4";
      } else {
        await writeText(api, sandboxId, `${directory}/source-url.txt`, source.url);
        args = "fetch-file source-url.txt result.mp4";
      }
      const processId = await launch(api, sandboxId, `${args} ${preset}`);
      const deadline = Date.now() + 12 * 60 * 1000;
      const reported = new Set<string>();
      while (Date.now() < deadline) {
        const status = await api.commandStatus({ sandboxId, processId });
        if ("url" in source && source.referenceUrl) {
          for (const line of status.stdout?.split("\n") ?? []) {
            if (line && !reported.has(line)) {
              reported.add(line);
              console.log(line);
            }
          }
        }
        if (!status.running) {
          if (status.exitCode !== 0) {
            const reason = status.stderr?.split("\n").find((line) => /^(Claude |FFmpeg could not|Media download failed|Could not sample|Reference preview failed|Face detection)/.test(line));
            throw new Error(reason || "The Boat editing process did not complete successfully.");
          }
          const download = await api.createDownloadUrl({ sandboxId, path: `${directory}/result.mp4` });
          const rendered = join(workspace, "result.mp4");
          await downloadMedia(download.url, rendered);
          await link(rendered, output);
          if (preset === "claude" && !reported.size && status.stdout) console.log(status.stdout.trim());
          return output;
        }
        await delay(1500);
      }
      throw new Error("Timed out waiting for the Boat edit.");
    } finally {
      await stopSandbox(api, sandboxId);
    }
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
}
