import { execFile } from "node:child_process";
import { unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { downloadMedia } from "./media.ts";

const exec = promisify(execFile);

async function inspectClip(path: string) {
  const { stdout } = await exec("ffprobe", [
    "-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height,duration:stream_side_data=rotation",
    "-of", "json", path,
  ], { timeout: 20_000 });
  const info = JSON.parse(stdout) as {
    format: { duration?: string };
    streams: { codec_type: string; width: number; height: number; duration?: string; side_data_list?: { rotation?: number }[] }[];
  };
  const video = info.streams.find((stream) => stream.codec_type === "video");
  const duration = Number(video?.duration) || Number(info.format.duration);
  if (!video?.width || !video.height || !Number.isFinite(duration) || duration <= 0) {
    throw new Error("Timeline clips must contain readable video.");
  }
  const rotation = video.side_data_list?.find((entry) => entry.rotation !== undefined)?.rotation ?? 0;
  const rotated = Math.abs(rotation % 180) === 90;
  return {
    duration,
    width: rotated ? video.height : video.width,
    height: rotated ? video.width : video.height,
    audio: info.streams.some((stream) => stream.codec_type === "audio"),
  };
}

/** Make one source with the submitted clip order. B-roll stays available as separate cutaways. */
export async function downloadTimeline(urls: string[], workspace: string, maxSeconds: number) {
  const output = join(workspace, "source.mp4");
  if (urls.length === 1) {
    await downloadMedia(urls[0], output);
    return output;
  }
  let canvas: { width: number; height: number } | undefined;
  let total = 0;
  const segments: { name: string; duration: number }[] = [];
  for (const [index, url] of urls.entries()) {
    const raw = join(workspace, `input-${index}.video`);
    await downloadMedia(url, raw);
    const clip = await inspectClip(raw);
    total += clip.duration;
    if (total > maxSeconds + 0.5) throw new Error(`Captioned edits support timelines up to ${maxSeconds} seconds.`);
    if (!canvas) {
      const scale = Math.min(1, 1080 / clip.width, 1920 / clip.height);
      const even = (value: number) => Math.max(2, Math.floor(value * scale / 2) * 2);
      canvas = { width: even(clip.width), height: even(clip.height) };
    }
    const { width, height } = canvas;
    const name = `segment-${index}.mp4`;
    const fit = `scale=${width}:${height}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30`;
    await exec("ffmpeg", [
      "-v", "error", "-nostdin", "-i", raw,
      ...(clip.audio ? [] : ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"]),
      "-map", "0:v:0", "-map", clip.audio ? "0:a:0" : "1:a:0",
      "-vf", fit, "-af", "aresample=48000:async=1:first_pts=0,apad",
      "-t", String(clip.duration), "-shortest", "-c:v", "libx264", "-preset", "fast", "-pix_fmt", "yuv420p",
      "-c:a", "aac", "-ar", "48000", "-ac", "2", join(workspace, name),
    ], { timeout: 3 * 60_000 });
    await unlink(raw);
    segments.push({ name, duration: clip.duration });
  }
  const manifest = join(workspace, "timeline.txt");
  await writeFile(manifest, segments.map(({ name, duration }) => `file '${name}'\nduration ${duration.toFixed(6)}\n`).join(""));
  await exec("ffmpeg", [
    "-v", "error", "-nostdin", "-f", "concat", "-safe", "1", "-i", manifest, "-c", "copy", output,
  ], { timeout: 120_000 });
  return output;
}
