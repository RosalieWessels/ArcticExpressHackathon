import { execFile } from "node:child_process";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import type { Word } from "./analysis.ts";
import { maxBrollClips, maxCutaways, type Cutaway } from "./caption-plan.ts";
import { sampleFrame } from "./claude-preview.ts";
import { timesOverlap, type TimeRange } from "./graphics.ts";
import { downloadMedia } from "./media.ts";

/*
 * B-roll cutaways: the creator's B-roll clips fill the whole frame for a moment while the voice and the
 * captions continue. A full-frame cutaway never covers part of the face (worker/skills/reel-editing.md,
 * hard rule 1). Claude picks the clip, the words it plays over and where in the clip to start; the worker
 * trims each moment into its own muted file, so the composition only has to show it.
 */

const exec = promisify(execFile);

/** A downloaded B-roll clip, with a few stills so the planner can see what it shows. */
export interface BrollClip { name: string; path: string; duration: number; width: number; height: number; frames: { t: number; data: string }[] }
/** A cutaway trimmed to its own file, timed on the main video. */
export interface TimedCutaway extends TimeRange { file: string; clip: string }

/** Cutaways are long enough to register and short enough to come back to the speaker. */
const shortest = 0.9;
const longest = 4.5;
/** The face stays on screen for the hook: no cutaway starts before this. */
const hookSeconds = 1.6;
/** Seconds of the speaker between two cutaways, so they read as separate beats. */
const gap = 1.5;

async function probe(path: string) {
  const { stdout } = await exec("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "json", path], { timeout: 20_000 });
  const info: { streams?: { width?: number; height?: number }[]; format?: { duration?: string } } = JSON.parse(stdout);
  const duration = Number(info.format?.duration);
  return { duration: duration > 0 && Number.isFinite(duration) ? duration : 0, width: info.streams?.[0]?.width ?? 0, height: info.streams?.[0]?.height ?? 0 };
}

/** Downloads each B-roll clip and takes three stills from it. Clips that fail to download or decode are skipped. */
export async function downloadBroll(clips: { name: string; url: string }[] | undefined, workspace: string): Promise<BrollClip[]> {
  const found: BrollClip[] = [];
  for (const [index, clip] of (clips ?? []).slice(0, maxBrollClips).entries()) {
    const path = join(workspace, `broll-source-${index}`);
    try {
      await downloadMedia(clip.url, path, { timeoutMs: 240_000, maxBytes: 1024 * 1024 * 1024 });
      const { duration, width, height } = await probe(path);
      if (duration < 0.5 || !width || !height) throw new Error("Too short or no video.");
      const frames = [];
      for (const t of [0.15, 0.5, 0.85].map((share) => Number((duration * share).toFixed(2)))) {
        const data = await sampleFrame(path, t).catch(() => undefined);
        if (data) frames.push({ t, data });
      }
      found.push({ name: clip.name, path, duration, width, height, frames });
    } catch {
      console.warn(`Could not use B-roll clip ${index + 1}.`);
      await rm(path, { force: true });
    }
  }
  console.log(`B-roll ready: ${found.length} of ${clips?.length ?? 0} clips.`);
  return found;
}

/** Cleans Claude's cutaways: a known clip, words in order, at most `maxCutaways`. */
export function cleanCutaways(cutaways: unknown, words: Word[], clipNames: string[]): Cutaway[] {
  if (!Array.isArray(cutaways)) return [];
  return cutaways.flatMap((cutaway) => {
    const { clip, startWord, endWord, from } = cutaway ?? {};
    if (typeof clip !== "string" || !clipNames.includes(clip)) return [];
    if (!Number.isInteger(startWord) || !Number.isInteger(endWord) || !words[startWord] || !words[endWord] || endWord < startWord) return [];
    return [{ clip, startWord, endWord, from: typeof from === "number" && Number.isFinite(from) ? Math.max(0, from) : 0 }];
  }).sort((a, b) => a.startWord - b.startWord).slice(0, maxCutaways);
}

/**
 * Cutaways for edits planned without Claude, or when Claude planned none: each clip once, in turn, on the
 * first word after a pause or a sentence end, spread through the middle of the video.
 */
export function autoCutaways(words: Word[], clips: BrollClip[], duration: number): Cutaway[] {
  if (!clips.length || duration < 6) return [];
  const count = Math.min(maxCutaways, Math.max(1, Math.round(duration / 9)), clips.length * 3);
  const picked: Cutaway[] = [];
  for (let slot = 0; slot < count; slot += 1) {
    const target = hookSeconds + (duration - hookSeconds - 2) * (slot + 0.5) / count;
    const candidates = words.map((word, index) => ({ word, index })).filter(({ word, index }) =>
      word.start >= Math.max(hookSeconds, target - 2) && word.start <= target + 2 &&
      (index === 0 || word.start - words[index - 1].end > 0.25 || /[.?!,]["')]?$/.test(words[index - 1].text)));
    const start = candidates[0]?.index ?? words.findIndex((word) => word.start >= target);
    if (start < 0 || (picked.length && words[picked.at(-1)!.endWord].end > words[start].start - 1.5)) continue;
    let end = start;
    while (words[end + 1] && words[end + 1].end - words[start].start <= 2.6) end += 1;
    const clip = clips[slot % clips.length];
    picked.push({ clip: clip.name, startWord: start, endWord: end, from: Math.min(clip.duration * 0.2, Math.max(0, clip.duration - 3)) });
  }
  return picked;
}

/**
 * When each cutaway shows on the main video: from its first word to just after its last, between
 * `shortest` and `longest` seconds, after the hook, and never overlapping another cutaway or a `busy` time
 * (graphics and photos, which already own those moments).
 */
export function timeCutaways(cutaways: Cutaway[], words: Word[], duration: number, clips: BrollClip[], busy: TimeRange[] = []) {
  const timed: (Cutaway & TimeRange)[] = [];
  for (const cutaway of cutaways) {
    const clip = clips.find((entry) => entry.name === cutaway.clip);
    if (!clip) continue;
    const start = Math.max(hookSeconds, words[cutaway.startWord].start - 0.04);
    // Stop a little before the clip's last frame: decoders round the end down.
    const playable = clip.duration - 0.12;
    const from = Math.min(cutaway.from, Math.max(0, playable - shortest));
    const spoken = Math.max(words[cutaway.endWord].end + 0.12, start + shortest);
    const range = { start, end: Math.min(duration - 0.3, start + longest, start + playable - from, spoken) };
    if (range.end - range.start < shortest - 0.01) continue;
    const spaced = { start: range.start - gap, end: range.end + gap };
    if (timed.some((other) => timesOverlap(other, spaced)) || busy.some((other) => timesOverlap(other, range))) continue;
    timed.push({ ...cutaway, from, ...range });
  }
  return timed.sort((a, b) => a.start - b.start);
}

/**
 * Fills the frame with the clip. A clip whose shape is close to the frame's is cropped to fill it; a much wider
 * or taller one (landscape B-roll in a vertical reel) fits inside, over a blurred, darkened fill of itself,
 * so the subject is not cropped away (worker/skills/reel-editing.md).
 */
function frame(clip: BrollClip, width: number, height: number) {
  const fill = `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}`;
  const ratio = (clip.width / clip.height) / (width / height);
  if (ratio < 1.35 && ratio > 1 / 1.35) return fill;
  const blur = Math.max(8, Math.round(Math.min(width, height) / 30));
  return `split[back][front];[back]${fill},boxblur=${blur}:2,eq=brightness=-0.18[fill];`
    + `[front]scale=${width}:${height}:force_original_aspect_ratio=decrease[fit];[fill][fit]overlay=(W-w)/2:(H-h)/2`;
}

/** Trims each cutaway into a muted file that fills the frame, ready to drop into the composition. */
export async function renderCutaways(timed: (Cutaway & TimeRange)[], clips: BrollClip[], workspace: string, width: number, height: number) {
  const rendered: TimedCutaway[] = [];
  for (const [index, cutaway] of timed.entries()) {
    const clip = clips.find((entry) => entry.name === cutaway.clip)!;
    const file = `cutaway-${index}.mp4`;
    try {
      await exec("ffmpeg", [
        "-v", "error", "-nostdin", "-y", "-ss", cutaway.from.toFixed(3), "-i", clip.path, "-frames:v", String(Math.ceil((cutaway.end - cutaway.start) * 30) + 1),
        "-vf", `${frame(clip, width, height)},setsar=1,fps=30,tpad=stop_mode=clone:stop_duration=0.3`,
        "-an", "-c:v", "libx264", "-preset", "fast", "-pix_fmt", "yuv420p", "-movflags", "+faststart", join(workspace, file),
      ], { timeout: 120_000 });
      rendered.push({ file, clip: cutaway.clip, start: cutaway.start, end: cutaway.end });
      console.log(`Cutaway to ${cutaway.clip} at ${cutaway.start.toFixed(2)}s for ${(cutaway.end - cutaway.start).toFixed(2)}s.`);
    } catch {
      console.warn(`Could not cut B-roll for the cutaway at ${cutaway.start.toFixed(2)}s.`);
    }
  }
  return rendered;
}

/** The cutaway videos (track 5), above the footage and below pictures, graphics and captions. */
export function cutawayClips(cutaways: TimedCutaway[]) {
  return cutaways.map((cutaway, index) =>
    `<video id="cutaway-${index}" class="clip cutaway" src="${cutaway.file}" muted playsinline data-has-audio="false" data-start="${cutaway.start.toFixed(3)}" data-duration="${(cutaway.end - cutaway.start).toFixed(3)}" data-track-index="5"></video>`).join("");
}

export const cutawayStyles = ".cutaway{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:0;opacity:0}";

/** GSAP for the cutaways: a quick cut in with a small settle, a slow push while shown, a quick cut back. */
export const cutawayTimeline = `
  for (const cutaway of document.querySelectorAll(".cutaway")) {
    const start = Number(cutaway.dataset.start);
    const end = start + Number(cutaway.dataset.duration);
    tl.fromTo(cutaway, {opacity:0, scale:1.08}, {opacity:1, scale:1.02, duration:0.12, ease:"power2.out", immediateRender:false}, start);
    tl.to(cutaway, {scale:1, duration:Math.max(0.1, end - start - 0.2), ease:"none"}, start + 0.12);
    tl.to(cutaway, {opacity:0, duration:0.08}, end - 0.08);
  }`;
