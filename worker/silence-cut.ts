/**
 * Dead-air removal for talking-head footage. Pauses where nobody speaks are cut out of opening.mp4 (picture and
 * sound together) before the edit is planned, so captions, graphics, B-roll and the final audio mux all work on the
 * tightened clip. A pause is cut only when the transcript has no words in it and FFmpeg's silencedetect agrees it is
 * quiet, so laughs, breaths before a line, or speech the transcript missed stay in. Each cut keeps a short breath
 * on both sides so speech never sounds clipped.
 */
import { execFile } from "node:child_process";
import { rename } from "node:fs/promises";
import { promisify } from "node:util";
import type { Word } from "./analysis.ts";
import type { FaceSample } from "./editing-rules.ts";

const exec = promisify(execFile);

/** A pause shorter than this is a natural beat and stays. */
export const minDeadAir = 0.6;
/** Breath kept after the last word before a cut, and before the first word after it. */
const keepBefore = 0.14;
const keepAfter = 0.1;
/** At the very start the first word comes almost at once; at the end the last word gets a short tail. */
const leadIn = 0.08;
const tail = 0.35;
/** silencedetect threshold and minimum length; a gap must be this quiet over most of its length to be cut. */
const quietFloorDb = -35;
const quietCoverage = 0.7;

export interface Range { start: number; end: number }

export interface SilenceCut {
  /** Source time ranges kept, in order. */
  kept: Range[];
  /** Seconds removed. */
  removed: number;
  /** Times in the tightened clip where a pause was cut out (jump cuts). */
  jumpCuts: number[];
}

/** True when a face is visible in most of the clip: the footage is a talking head. */
export function isTalkingHead(faces: FaceSample[]) {
  return faces.length > 0 && faces.filter((sample) => sample.box).length / faces.length >= 0.6;
}

/** A creator who asks to keep the pauses, or for no cuts, gets the clip untouched. */
export function keepsPauses(instructions?: string) {
  return /\b(keep|leave|don'?t (cut|remove|trim))\b[^.]{0,30}\b(pauses?|silences?|dead air|gaps?)\b|\bno (jump ?)?cuts\b|\bdon'?t cut\b/i.test(instructions ?? "");
}

/** Quiet stretches of the clip's audio, from FFmpeg's silencedetect. */
export async function quietRanges(video: string, duration: number): Promise<Range[]> {
  const { stderr } = await exec("ffmpeg", [
    "-hide_banner", "-nostats", "-nostdin", "-i", video, "-vn", "-map", "0:a:0",
    "-af", `silencedetect=noise=${quietFloorDb}dB:d=0.25`, "-f", "null", "-",
  ], { timeout: 120_000, maxBuffer: 16 * 1024 * 1024 });
  const ranges: Range[] = [];
  let start: number | undefined;
  for (const match of stderr.matchAll(/silence_(start|end): (-?\d+(?:\.\d+)?)/g)) {
    const time = Math.max(0, Number(match[2]));
    if (match[1] === "start") start = time;
    else if (start !== undefined) {
      ranges.push({ start, end: Math.min(duration, time) });
      start = undefined;
    }
  }
  if (start !== undefined) ranges.push({ start, end: duration });
  return ranges;
}

const quietShare = (gap: Range, quiet: Range[]) => {
  const covered = quiet.reduce((sum, range) => sum + Math.max(0, Math.min(gap.end, range.end) - Math.max(gap.start, range.start)), 0);
  return covered / Math.max(1e-6, gap.end - gap.start);
};

/**
 * The source ranges to keep: everything except the quiet gaps between words (and before the first and after the
 * last word), each trimmed down to a short breath. Boundaries snap to the frame grid so picture and sound stay in sync.
 */
export function planCut(words: Word[], quiet: Range[], duration: number, fps: number): SilenceCut | undefined {
  if (words.length < 3) return undefined;
  const snap = (time: number) => Math.round(Math.min(duration, Math.max(0, time)) * fps) / fps;
  const cuts: Range[] = [];
  const consider = (gap: Range, before: number, after: number, shortest = minDeadAir) => {
    if (gap.end - gap.start < shortest) return;
    if (quietShare(gap, quiet) < quietCoverage) return;
    const cut = { start: snap(gap.start + before), end: snap(gap.end - after) };
    if (cut.end - cut.start >= 0.2) cuts.push(cut);
  };
  // Any wait before the first word costs the hook, so the start is trimmed from a quarter second.
  consider({ start: 0, end: words[0].start }, 0, leadIn, 0.25);
  for (let index = 1; index < words.length; index += 1) {
    consider({ start: words[index - 1].end, end: words[index].start }, keepBefore, keepAfter);
  }
  consider({ start: words[words.length - 1].end, end: duration }, tail, 0);
  if (!cuts.length) return undefined;
  const kept: Range[] = [];
  let cursor = 0;
  for (const cut of cuts) {
    if (cut.start > cursor) kept.push({ start: cursor, end: cut.start });
    cursor = Math.max(cursor, cut.end);
  }
  if (snap(duration) > cursor) kept.push({ start: cursor, end: snap(duration) });
  const removed = cuts.reduce((sum, cut) => sum + cut.end - cut.start, 0);
  // Nothing worth a re-encode, or so much gone that the speech timing is suspect.
  if (removed < 0.4 || kept.reduce((sum, range) => sum + range.end - range.start, 0) < duration * 0.35) return undefined;
  const jumpCuts: number[] = [];
  let offset = 0;
  kept.forEach((range, index) => {
    if (index > 0 && range.start > 0) jumpCuts.push(Number(offset.toFixed(3)));
    offset += range.end - range.start;
  });
  return { kept, removed, jumpCuts };
}

/** Maps a source time into the tightened clip, or undefined when that moment was cut out. */
export function mapTime(kept: Range[], time: number) {
  let offset = 0;
  for (const range of kept) {
    if (time >= range.start && time <= range.end) return offset + time - range.start;
    offset += range.end - range.start;
  }
  return undefined;
}

/** Moves words onto the tightened clip. Words never sit inside a cut, but their edges are clamped to be safe. */
export function remapWords(kept: Range[], words: Word[]): Word[] {
  const nearest = (time: number) => {
    const inside = mapTime(kept, time);
    if (inside !== undefined) return inside;
    let offset = 0;
    for (const range of kept) {
      if (time < range.start) return offset;
      offset += range.end - range.start;
    }
    return offset;
  };
  return words.map((word) => {
    const start = nearest(word.start);
    return { ...word, start, end: Math.max(start + 0.01, nearest(word.end)) };
  });
}

/** Drops face samples from cut stretches and moves the rest onto the tightened clip. */
export function remapFaces(kept: Range[], faces: FaceSample[]): FaceSample[] {
  return faces.flatMap((sample) => {
    const t = mapTime(kept, sample.t);
    return t === undefined ? [] : [{ ...sample, t }];
  });
}

/** Output frame rates: common rates whose frame length is a whole number of 48 kHz samples. */
const gridRates = [24, 25, 30, 48, 50, 60];

/** The clip's frame rate, snapped to the nearest rate in `gridRates`. */
async function frameRate(video: string) {
  const { stdout } = await exec("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=avg_frame_rate", "-of", "csv=p=0", video], { timeout: 20_000 });
  const [numerator, denominator] = stdout.trim().split("/").map(Number);
  const rate = denominator ? numerator / denominator : numerator;
  if (!Number.isFinite(rate) || rate <= 0) return 30;
  return gridRates.reduce((best, candidate) => Math.abs(candidate - rate) < Math.abs(best - rate) ? candidate : best);
}

/**
 * Cuts the dead air out of `video` in place. Returns the cut (with the jump-cut times) and the new duration, or
 * undefined when there is nothing to cut. Video is made constant frame rate and every stretch starts and ends on its
 * frame grid, so picture and sound keep exactly the same stretches.
 */
export async function cutDeadAir(video: string, words: Word[], duration: number): Promise<(SilenceCut & { duration: number }) | undefined> {
  const [fps, quiet] = await Promise.all([frameRate(video), quietRanges(video, duration)]);
  const cut = planCut(words, quiet, duration, fps);
  if (!cut) return undefined;
  const keep = cut.kept.map((range) => `between(t,${range.start.toFixed(4)},${(range.end - 0.5 / fps).toFixed(4)})`).join("+");
  // Picture: constant frame rate, then keep whole frames on the grid. Sound: trimmed sample-exactly to the same
  // stretches and joined (aselect drops nothing in some FFmpeg 8 builds, so it is not used).
  const segments = cut.kept.length;
  const graph = [
    `[0:v:0]fps=${fps},select='${keep}',setpts=N/${fps}/TB[v]`,
    `[0:a:0]aresample=48000,asplit=${segments}${cut.kept.map((_, index) => `[s${index}]`).join("")}`,
    ...cut.kept.map((range, index) => `[s${index}]atrim=start=${range.start.toFixed(6)}:end=${range.end.toFixed(6)},asetpts=PTS-STARTPTS[t${index}]`),
    `${cut.kept.map((_, index) => `[t${index}]`).join("")}concat=n=${segments}:v=0:a=1[a]`,
  ].join(";");
  const output = video.replace(/\.mp4$/, "-tight.mp4");
  await exec("ffmpeg", [
    "-v", "error", "-nostdin", "-y", "-i", video,
    "-filter_complex", graph, "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "fast", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-movflags", "+faststart", output,
  ], { timeout: 180_000 });
  const { stdout } = await exec("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=duration", "-of", "csv=p=0", output], { timeout: 20_000 });
  const tightened = Number(stdout.trim());
  const expected = cut.kept.reduce((sum, range) => sum + range.end - range.start, 0);
  if (!Number.isFinite(tightened) || Math.abs(tightened - expected) > 0.15) throw new Error(`Tightened clip is ${tightened} s, expected ${expected.toFixed(2)} s.`);
  await rename(output, video);
  return { ...cut, duration: Math.min(tightened, expected) };
}
