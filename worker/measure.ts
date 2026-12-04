import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { MeasuredVideo } from "../types";
import type { Word } from "./analysis.ts";

const exec = promisify(execFile);

/*
 * Measures a finished edit so the studio can suggest improvements without another Boat run: size and length (FFprobe),
 * shot changes (FFmpeg scene detection), integrated loudness (EBU R128), and the transcript the edit was
 * captioned from, grouped into lines. The edit renders on the source's timeline, so word times carry over.
 */

/** A shot change is a frame whose scene score is above this (FFmpeg's scene filter, 0 to 1). */
const sceneThreshold = 0.3;
const maxShots = 400;
const maxLines = 200;
const maxLineWords = 9;
/** A pause this long between words starts a new transcript line. */
const lineBreakSeconds = 0.6;
const round = (value: number, places = 2) => Number(value.toFixed(places));

const visualSampleRate = 4;
const visualSampleSize = 48;
const visualSamplePixels = visualSampleSize ** 2;
const blankRunSamples = 1.5 * visualSampleRate;

async function visualSamples(video: string) {
  const { stdout } = await exec("ffmpeg", [
    "-v", "error", "-xerror", "-nostdin", "-threads", "2", "-filter_threads", "1", "-i", video,
    "-map", "0:v:0", "-an", "-vf", `fps=${visualSampleRate}:start_time=0,scale=${visualSampleSize}:${visualSampleSize},format=gray`,
    "-f", "rawvideo", "-",
  ], { encoding: "buffer", timeout: 45_000, maxBuffer: 2 * 1024 * 1024 });
  if (!stdout.length) throw new Error("Could not sample video frames for the blank-picture check.");
  return stdout;
}

/** Catch sustained near-black frames introduced by rendering, even with readable captions over them. */
export async function assertVisibleFootage(source: string, rendered: string) {
  const [input, output] = await Promise.all([visualSamples(source), visualSamples(rendered)]);
  const total = Math.floor(Math.min(input.length, output.length) / visualSamplePixels);
  let consecutiveBlank = 0;
  for (let sample = 0; sample < total; sample++) {
    const offset = sample * visualSamplePixels;
    let visibleSource = 0;
    let darkOutput = 0;
    for (let i = offset; i < offset + visualSamplePixels; i++) {
      if (input[i] >= 48) visibleSource++;
      if (output[i] <= 28) darkOutput++;
    }
    const obscured = visibleSource >= visualSamplePixels * 0.3 && darkOutput >= visualSamplePixels * 0.9;
    consecutiveBlank = obscured ? consecutiveBlank + 1 : 0;
    if (consecutiveBlank === blankRunSamples) {
      const start = (sample + 1 - blankRunSamples) / visualSampleRate;
      throw new Error(`Rendered picture is nearly black for at least 1.5 s from ${start.toFixed(2)} s while the source footage is visible.`);
    }
  }
}

async function probe(video: string) {
  const { stdout } = await exec("ffprobe", [
    "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "json", video,
  ], { timeout: 20_000 });
  const data = JSON.parse(stdout) as { streams?: { width?: number; height?: number }[]; format?: { duration?: string } };
  const durationSeconds = Number(data.format?.duration);
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) throw new Error("FFprobe could not read the edit's duration.");
  return { durationSeconds, width: data.streams?.[0]?.width, height: data.streams?.[0]?.height };
}

/** Start times of new shots, from FFmpeg's scene score. */
async function sceneChanges(video: string) {
  const { stderr } = await exec("ffmpeg", [
    "-hide_banner", "-nostats", "-i", video, "-an", "-vf", `select='gt(scene,${sceneThreshold})',showinfo`, "-f", "null", "-",
  ], { timeout: 120_000, maxBuffer: 16 * 1024 * 1024 });
  return [...stderr.matchAll(/pts_time:(\d+(?:\.\d+)?)/g)].map((match) => Number(match[1])).filter(Number.isFinite);
}

/** Integrated loudness in LUFS, or undefined when the edit has no audio. */
async function loudness(video: string) {
  const { stderr } = await exec("ffmpeg", [
    "-hide_banner", "-nostats", "-i", video, "-vn", "-map", "0:a:0?", "-af", "ebur128=framelog=quiet", "-f", "null", "-",
  ], { timeout: 120_000, maxBuffer: 4 * 1024 * 1024 });
  // The summary at the end reads "Integrated loudness: I: -14.2 LUFS".
  const value = [...stderr.matchAll(/I:\s+(-?\d+(?:\.\d+)?) LUFS/g)].at(-1)?.[1];
  const lufs = value === undefined ? NaN : Number(value);
  return Number.isFinite(lufs) && lufs > -70 ? round(lufs, 1) : undefined;
}

/** Words grouped into readable lines: a new line after a sentence end, a pause, or a few words. */
export function transcriptLines(words: Word[], durationSeconds: number) {
  const lines: { start: number; end: number; text: string }[] = [];
  let current: Word[] = [];
  const flush = () => {
    if (!current.length) return;
    const text = current.map((word) => word.text.trim()).filter(Boolean).join(" ").slice(0, 300);
    if (text) lines.push({ start: round(current[0].start), end: round(Math.min(durationSeconds, current.at(-1)!.end)), text });
    current = [];
  };
  for (const word of words) {
    if (word.start >= durationSeconds) break;
    const previous = current.at(-1);
    if (previous && word.start - previous.end > lineBreakSeconds) flush();
    current.push(word);
    if (current.length >= maxLineWords || /[.!?]$/.test(word.text.trim())) flush();
  }
  flush();
  return lines.slice(0, maxLines);
}

export async function measureVideo(video: string, words: Word[]): Promise<MeasuredVideo> {
  const { durationSeconds, width, height } = await probe(video);
  const [changes, lufs] = await Promise.all([sceneChanges(video), loudness(video).catch(() => undefined)]);
  const starts = [0, ...changes.filter((time) => time > 0.25 && time < durationSeconds - 0.1)].slice(0, maxShots);
  const shots = starts.map((start, index) => ({ start: round(start), end: round(starts[index + 1] ?? durationSeconds) }));
  return {
    durationSeconds: round(durationSeconds),
    width,
    height,
    shots,
    avgShotSeconds: round(durationSeconds / shots.length),
    cutsPerMinute: round(((shots.length - 1) / durationSeconds) * 60, 1),
    transcript: transcriptLines(words, durationSeconds),
    loudnessLufs: lufs,
  };
}
