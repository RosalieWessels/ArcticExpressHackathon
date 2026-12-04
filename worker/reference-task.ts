import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import type { ReferenceStyle } from "../types";
import { measureVideo } from "./measure.ts";
import { analyzeOverlays } from "./overlay-timeline.ts";
import { downloadMedia, uploadMedia } from "./media.ts";
import { downloadReference, friendlyReferenceError } from "./reference-download.ts";
import { sampleStyleFrames, type SampledVideo } from "./reference-preview.ts";

// 2: adds the measured overlay timeline and its example sheet. Older references are analyzed again.
export const referenceAnalysisVersion = 3;
type Measurements = Omit<ReferenceStyle, "sheetKey" | "version">;
type ImportedVideo = { filename: string; durationSeconds?: number };
export interface ReferenceEvent {
  attempt: string;
  video?: ImportedVideo;
  style?: Measurements;
  error?: string;
}

export interface ReferenceTask {
  attempt: string;
  sourceLink?: string;
  inputUrl?: string;
  videoUploadUrl?: string;
  sheetUploadUrl?: string;
  /** Where the example sheet of the reference's overlays goes (worker/overlay-timeline.ts). */
  overlaySheetUploadUrl?: string;
  callbackUrl: string;
  callbackToken: string;
  apiKey?: string;
}

const exec = promisify(execFile);
const fields = ["captionStyle", "motion", "overlays", "framing"] as const;

async function describe(sample: SampledVideo, apiKey?: string) {
  const notes = { captionStyle: "", motion: "", overlays: "", framing: "" };
  if (!apiKey) return notes;
  const content = [
    { type: "text", text: "Describe the reusable editing style of this reference video using the timestamped stills. Characterize caption typography, color, placement and emphasis, recurring overlay types, visual changes and framing. Describe motion only when the samples support it. Do not copy text visible in the video. Keep each field under 350 characters." },
    ...sample.frames.flatMap(({ t, data }) => [
      { type: "text", text: `${t}s` },
      { type: "image", source: { type: "base64", media_type: "image/jpeg", data } },
    ]),
  ];
  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(75_000),
      headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: "claude-haiku-4-5-20251001", max_tokens: 1200, messages: [{ role: "user", content }],
        output_config: {
          format: { type: "json_schema", schema: {
            type: "object", properties: Object.fromEntries(fields.map((field) => [field, { type: "string" }])),
            required: fields, additionalProperties: false,
          } },
        },
      }),
    });
    if (!response.ok) return notes;
    const { content: result } = await response.json() as { content: { type: string; text?: string }[] };
    const parsed = JSON.parse(result.find((block) => block.type === "text")?.text ?? "{}");
    for (const field of fields) if (typeof parsed[field] === "string") notes[field] = parsed[field].slice(0, 350);
  } catch {
    console.warn("Reference style descriptions were unavailable. Keeping the sheet and measured pacing.");
  }
  return notes;
}

async function buildStyle(video: string, workspace: string, task: ReferenceTask): Promise<Measurements> {
  const [sample, measurements] = await Promise.all([
    sampleStyleFrames(video, 9),
    measureVideo(video, []),
  ]);
  if (!sample.frames.length) throw new Error("No reference frames could be read.");
  const sheet = join(workspace, "reference-sheet.jpg");
  await Promise.all(sample.frames.map(({ data }, index) =>
    writeFile(join(workspace, `frame-${index}.jpg`), Buffer.from(data, "base64"))));
  await exec("ffmpeg", [
    "-v", "error", "-nostdin", "-start_number", "0", "-i", join(workspace, "frame-%d.jpg"),
    "-vf", "scale=240:-2,tile=3x3:padding=2:color=black", "-frames:v", "1", sheet,
  ], { timeout: 20_000 });
  const [notes, , overlays] = await Promise.all([
    describe(sample, task.apiKey),
    uploadMedia(task.sheetUploadUrl!, sheet, "PUT", "image/jpeg"),
    // Measured overlays: how many, what kind, where and how they move. Optional, so a failure keeps the rest.
    task.apiKey ? analyzeOverlays(video, task.apiKey, workspace).catch((error) => {
      console.warn(`Overlay measurement unavailable: ${error instanceof Error ? error.message : error}`);
      return undefined;
    }) : undefined,
  ]);
  let overlaySheet = false;
  if (overlays?.examples && task.overlaySheetUploadUrl) {
    overlaySheet = await uploadMedia(task.overlaySheetUploadUrl, overlays.examples.path, "PUT", "image/jpeg").then(() => true, () => false);
  }
  return {
    ...notes,
    ...(overlays && { overlayTimeline: overlays.timeline, overlayCaption: overlaySheet ? overlays.examples!.caption.slice(0, 2000) : undefined }),
    durationSeconds: measurements.durationSeconds ?? sample.duration,
    cutsPerMinute: measurements.cutsPerMinute ?? 0,
    shotStarts: (measurements.shots ?? []).slice(1).map(({ start }) => start),
    frameTimes: sample.frames.map(({ t }) => t),
  };
}

async function deliver(task: ReferenceTask, event: ReferenceEvent) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await fetch(task.callbackUrl, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(15_000),
      headers: { authorization: `Bearer ${task.callbackToken}`, "content-type": "application/json" },
      body: JSON.stringify(event),
    }).catch(() => undefined);
    if (response?.ok || response?.status === 404) return;
    await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
  }
  throw new Error("Reference callback was unavailable.");
}

export async function runReferenceTask(jobPath: string) {
  const task = JSON.parse(await readFile(jobPath, "utf8")) as ReferenceTask;
  await unlink(jobPath);
  const workspace = await mkdtemp(join(process.cwd(), ".reference-"));
  const event: ReferenceEvent = { attempt: task.attempt };
  try {
    try {
      let path = join(workspace, "reference.mp4");
      if (task.sourceLink) {
        const source = await downloadReference(task.sourceLink, workspace, true);
        path = source.path;
        await uploadMedia(task.videoUploadUrl!, path, "PUT", "video/mp4");
        event.video = { filename: source.title ? `${source.title}.mp4` : "Imported reference.mp4", durationSeconds: source.durationSeconds };
      } else {
        await downloadMedia(task.inputUrl!, path, { timeoutMs: 240_000, maxBytes: 2 * 1024 * 1024 * 1024 });
      }
      if (task.sheetUploadUrl) event.style = await buildStyle(path, workspace, task);
    } catch (error) {
      if (task.sourceLink && !event.video && error instanceof Error) {
        console.warn("Reference import failed:", error.message.replace(/https?:\/\/\S+/g, "[URL]").slice(-300));
      }
      event.error = task.sourceLink && !event.video ? friendlyReferenceError(error)
        : "The video is saved, but its style could not be analyzed. Try again.";
    }
    await deliver(task, event);
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
}
