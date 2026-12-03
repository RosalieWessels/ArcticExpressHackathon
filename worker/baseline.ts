import { execFile } from "node:child_process";
import { promisify } from "node:util";

const exec = promisify(execFile);

export type RenderPreset = "baseline" | "animate";

async function animationFilters(inputPath: string) {
  const { stdout } = await exec("ffprobe", [
    "-v", "error", "-select_streams", "v:0",
    "-show_entries", "stream=width,height,avg_frame_rate:format=duration",
    "-of", "json", inputPath,
  ], { timeout: 30_000 });
  const info: { streams: { width: number; height: number; avg_frame_rate: string }[]; format: { duration: string } } = JSON.parse(stdout);
  const stream = info.streams[0];
  const duration = Number(info.format.duration);
  const [numerator, denominator] = stream?.avg_frame_rate.split("/").map(Number) ?? [];
  const fps = numerator / denominator;
  if (!stream || !Number.isFinite(fps) || fps <= 0 || !Number.isFinite(duration) || duration <= 0) {
    throw new Error("The animation preset needs footage with a readable frame rate and duration.");
  }
  const width = Math.floor(stream.width / 2) * 2;
  const height = Math.floor(stream.height / 2) * 2;
  const frameRate = `${numerator}/${denominator}`;
  const frames = Math.max(1, Math.round(duration * fps));
  const inset = Math.max(12, Math.round(width * 0.052));
  const arm = Math.max(18, Math.round(width * 0.115));
  const thickness = Math.max(2, Math.round(width * 0.005));
  const accent = "0x64FFE0";
  const amber = "0xFFC76A";
  const corners = [
    [inset, inset, arm, thickness], [inset, inset, thickness, arm],
    [width - inset - arm, inset, arm, thickness], [width - inset - thickness, inset, thickness, arm],
    [inset, height - inset - thickness, arm, thickness], [inset, height - inset - arm, thickness, arm],
    [width - inset - arm, height - inset - thickness, arm, thickness],
    [width - inset - thickness, height - inset - arm, thickness, arm],
  ].map(([x, y, w, h]) =>
    `drawbox=x=${x}:y=${y}:w=${w}:h=${h}:color=${accent}@0.92:t=fill:enable='between(t,${duration * 0.08},${duration * 0.88})'`);
  const barWidth = Math.max(8, Math.floor(width * 0.91 / 2) * 2);
  const traceWidth = Math.max(8, Math.floor(width * 0.17 / 2) * 2);
  const traceY = height - inset * 2;
  const graph = [
    `[0:v]scale=${width}:${height},zoompan=z='1+0.09*pow(sin(PI*min(on/${frames},1)),2)':x='iw/2-iw/(2*zoom)':y='ih/2-ih/(2*zoom)':d=1:s=${width}x${height}:fps=${frameRate},setsar=1,${corners.join(",")}[frame]`,
    `color=c=${accent}:s=${barWidth}x6:r=${frameRate},format=rgba,colorchannelmixer=aa=0.68[beam]`,
    `[frame][beam]overlay=x=(main_w-overlay_w)/2:y='main_h*(t/${duration}-0.16)*1.95':shortest=1:enable='between(t,${duration * 0.18},${duration * 0.62})'[sweep]`,
    `color=c=${amber}:s=${traceWidth}x8:r=${frameRate},format=rgba,colorchannelmixer=aa=0.94[trace]`,
    `[sweep][trace]overlay=x='${inset}+(main_w-overlay_w-${inset * 2})*min(t/${duration},1)':y=${traceY}:shortest=1:enable='between(t,${duration * 0.08},${duration * 0.88})'[edited]`,
  ].join(";");
  return ["-filter_complex", graph, "-map", "[edited]"];
}

export async function renderBaseline(inputPath: string, outputPath: string, preset: RenderPreset = "baseline") {
  const filters = preset === "animate"
    ? await animationFilters(inputPath)
    : ["-map", "0:v:0", "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1"];
  await exec("ffmpeg", [
    "-hide_banner", "-loglevel", "error", "-nostdin", "-n",
    "-protocol_whitelist", "file",
    "-i", inputPath,
    ...filters, "-map", "0:a:0?",
    "-c:v", "libx264", "-preset", "fast", "-crf", "23", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-movflags", "+faststart", outputPath,
  ], { timeout: 10 * 60 * 1000 });

  const { stdout } = await exec("ffprobe", [
    "-v", "error", "-show_entries", "format=duration",
    "-of", "default=noprint_wrappers=1:nokey=1", outputPath,
  ], { timeout: 30_000 });
  const durationSeconds = Number(stdout.trim());
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    throw new Error("FFprobe could not determine the rendered duration.");
  }
  return durationSeconds;
}
