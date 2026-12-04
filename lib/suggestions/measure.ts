import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { dataMode } from "@/lib/config";
import { memoryMedia, sampleObjectKey, sampleVideo } from "@/lib/projects/store";
import { signedMediaUrl } from "@/lib/storage";
import type { MediaAnalysis, VideoAsset } from "@/types";
import { measureVideo } from "@/worker/measure";

/*
 * Measures a video on the app server with FFmpeg when it is installed: size, length, shot changes and loudness
 * (the same code the Boat worker runs, worker/measure.ts), plus whether there is sound and where the silences
 * are. This gives real numbers for any video the creator owns (uploads, library clips, old versions) instead
 * of the demo's made-up ones. Speech is not transcribed here; the Boat worker's measurements carry a transcript.
 */

const exec = promisify(execFile);
const scope = globalThis as typeof globalThis & { atelierFfmpeg?: Promise<boolean> };

/** Whether FFmpeg and FFprobe can run here. Checked once per server. */
export function canMeasureOnServer() {
  if (process.env.SUGGESTIONS_SERVER_MEASURE === "off") return Promise.resolve(false);
  return scope.atelierFfmpeg ??= Promise.all([
    exec("ffmpeg", ["-hide_banner", "-version"], { timeout: 5000 }),
    exec("ffprobe", ["-hide_banner", "-version"], { timeout: 5000 }),
  ]).then(() => true, () => false);
}

/** Runs `use` with a path or URL FFmpeg can read for the asset, cleaning up any temporary copy. */
export async function withMediaInput<T>(asset: Pick<VideoAsset, "id" | "objectKey" | "contentType">, use: (input: string) => Promise<T>) {
  if (asset.objectKey === sampleObjectKey) return use(join(process.cwd(), "public", sampleVideo));
  if (dataMode() !== "memory") return use(await signedMediaUrl(asset, "GET"));
  const bytes = memoryMedia().get(asset.objectKey);
  if (!bytes) throw new Error("The video's bytes are not in memory.");
  const folder = await mkdtemp(join(tmpdir(), "atelier-suggestions-"));
  try {
    const file = join(folder, "video");
    await writeFile(file, bytes);
    return await use(file);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/** Below this the track counts as silent. Speech sits well above it; room tone and hiss below. */
const silenceFloorDb = -35;
const minSilenceSeconds = 0.5;
const round = (value: number) => Number(value.toFixed(2));

async function hasAudioTrack(input: string) {
  const { stdout } = await exec("ffprobe", ["-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", input], { timeout: 20_000 });
  return stdout.trim().length > 0;
}

/** Quiet stretches from FFmpeg's silencedetect. */
export async function silences(input: string, durationSeconds: number) {
  const { stderr } = await exec("ffmpeg", [
    "-hide_banner", "-nostats", "-i", input, "-vn", "-map", "0:a:0", "-af", `silencedetect=noise=${silenceFloorDb}dB:d=${minSilenceSeconds}`, "-f", "null", "-",
  ], { timeout: 120_000, maxBuffer: 8 * 1024 * 1024 });
  const found: { start: number; end: number }[] = [];
  let start: number | undefined;
  for (const match of stderr.matchAll(/silence_(start|end): (-?\d+(?:\.\d+)?)/g)) {
    const time = Math.max(0, Number(match[2]));
    if (match[1] === "start") start = time;
    else if (start !== undefined) {
      found.push({ start: round(start), end: round(Math.min(time, durationSeconds)) });
      start = undefined;
    }
  }
  // Silence that runs to the end has no silence_end line.
  if (start !== undefined && start < durationSeconds) found.push({ start: round(start), end: round(durationSeconds) });
  return found.slice(0, 300);
}

/** Real measurements of the asset's file. */
export async function measureOnServer(asset: Pick<VideoAsset, "id" | "objectKey" | "contentType">): Promise<Partial<MediaAnalysis>> {
  return withMediaInput(asset, async (input) => {
    const [measured, audio] = await Promise.all([measureVideo(input, []), hasAudioTrack(input)]);
    const quiet = audio ? await silences(input, measured.durationSeconds!).catch(() => undefined) : [];
    return { ...measured, transcript: [], hasAudio: audio, silences: quiet };
  });
}

/** A 4×2 contact sheet of the video as base64 JPEG, so Claude sees the actual frames. */
export async function contactSheetOnServer(asset: Pick<VideoAsset, "id" | "objectKey" | "contentType">, durationSeconds: number) {
  if (!(await canMeasureOnServer()) || durationSeconds <= 0) return undefined;
  try {
    return await withMediaInput(asset, async (input) => {
      const { stdout } = await exec("ffmpeg", [
        "-hide_banner", "-loglevel", "error", "-i", input,
        "-vf", `fps=${(8 / durationSeconds).toFixed(4)},scale=270:-2,tile=4x2`, "-frames:v", "1", "-f", "image2pipe", "-c:v", "mjpeg", "-q:v", "5", "-",
      ], { timeout: 60_000, maxBuffer: 16 * 1024 * 1024, encoding: "buffer" });
      return stdout.length ? stdout.toString("base64") : undefined;
    });
  } catch {
    return undefined;
  }
}
