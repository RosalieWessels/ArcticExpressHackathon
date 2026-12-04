/**
 * Sound effects on visible actions, the way the creator's hand-made edits do it (Video_Editor's build scripts):
 * a short sound at the moment something appears, mixed under the voice. Planned edits get cues from what the
 * renderer placed (a pop when a photo pops up, a woosh when a graphic or B-roll cuts in); creative edits list their
 * own in sfx.json. The sounds are the creator's pack, cut into short clips, shipped as base64 Opus in
 * sfx-library.json (Boat only takes text files).
 */
import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);

/** Each sound and when to use it, for Claude Code's brief. */
export const soundEffects = {
  pop: "a photo, card, sticker or icon pops in (the most common one)",
  woosh: "something flies, slides or cuts in: a card sweeping in, a B-roll cutaway, a scene change",
  ding: "a success or reveal: the answer, a result, a checkmark",
  counter: "numbers or items ticking up, a list or tracker filling",
  impact: "a big claim or number slams in",
  glitch: "an error, failure or something breaking",
  money: "prices, money, credits",
  shutter: "a tap, click or photo snapshot",
  riser: "building tension right before a reveal (starts before it)",
} as const;
export type SoundName = keyof typeof soundEffects;
const names = Object.keys(soundEffects) as SoundName[];

export interface SoundCue { t: number; sound: SoundName; gain: number }

/** Gains from the creator's edits: 0.3–0.5 under a voice normalized to −14 LUFS. */
const defaultGain: Record<SoundName, number> = {
  pop: 0.4, woosh: 0.32, ding: 0.38, counter: 0.3, impact: 0.45, glitch: 0.32, money: 0.35, shutter: 0.42, riser: 0.3,
};

/** A creator who asks for no sound effects gets none. */
export function wantsNoSfx(instructions?: string) {
  return /\b(no|without|skip|remove|don'?t (add|use))\b[^.]{0,20}\b(sound effects?|sfx|sounds)\b/i.test(instructions ?? "");
}

/** Valid cues only, in order, at least 0.25 s apart, about one per second at most. */
export function cleanSoundCues(raw: unknown, duration: number): SoundCue[] {
  if (!Array.isArray(raw)) return [];
  const cues = raw.flatMap((cue) => {
    const sound = String(cue?.sound ?? cue?.name ?? "") as SoundName;
    const t = Number(cue?.t ?? cue?.time);
    if (!names.includes(sound) || !Number.isFinite(t) || t < 0 || t > duration - 0.05) return [];
    const gain = Number.isFinite(Number(cue?.gain)) ? Math.min(0.7, Math.max(0.05, Number(cue.gain))) : defaultGain[sound];
    return [{ t: Math.round(t * 1000) / 1000, sound, gain }];
  }).sort((a, b) => a.t - b.t);
  let last = -1;
  return cues.filter((cue) => {
    if (cue.t - last < 0.25) return false;
    last = cue.t;
    return true;
  }).slice(0, Math.ceil(duration) + 4);
}

/** Cues for a planned edit, from what the renderer actually placed. */
export function plannedSoundCues(placed: { pictures: { start: number }[]; graphics: { start: number }[]; cutaways: { start: number }[] }, duration: number) {
  return cleanSoundCues([
    ...placed.pictures.map(({ start }) => ({ t: start, sound: "pop" })),
    ...placed.graphics.map(({ start }) => ({ t: start, sound: "woosh" })),
    ...placed.cutaways.map(({ start }) => ({ t: Math.max(0, start - 0.08), sound: "woosh", gain: 0.28 })),
  ], duration);
}

/** Writes the sounds into `directory` as <name>.ogg and returns their paths. */
export async function installSounds(directory: string) {
  const library = JSON.parse(await readFile(new URL("./sfx-library.json", import.meta.url), "utf8")) as Record<string, string>;
  await mkdir(directory, { recursive: true });
  const paths = {} as Record<SoundName, string>;
  await Promise.all(names.map(async (name) => {
    if (!library[name]) return;
    paths[name] = join(directory, `${name}.ogg`);
    await writeFile(paths[name], Buffer.from(library[name], "base64"));
  }));
  return paths;
}

/**
 * Muxes the rendered picture with the voice from `voiceSource` and the cues. The voice is normalized to −14 LUFS
 * (reels loudness), each sound is delayed to its time, and a limiter keeps peaks below clipping. Without cues the
 * audio is copied as it is.
 */
export async function muxWithSounds(visual: string, voiceSource: string, output: string, cues: SoundCue[], workspace: string) {
  const { stdout } = await exec("ffprobe", ["-v", "error", "-select_streams", "a:0", "-show_entries", "stream=index", "-of", "csv=p=0", voiceSource], { timeout: 20_000 });
  const hasVoice = Boolean(stdout.trim());
  if (!cues.length || !hasVoice) {
    await exec("ffmpeg", ["-v", "error", "-nostdin", "-y", "-i", visual, "-i", voiceSource, "-map", "0:v:0", "-map", "1:a:0?", "-c", "copy", "-movflags", "+faststart", output], { timeout: 120_000 });
    return 0;
  }
  const sounds = await installSounds(join(workspace, ".sfx"));
  const used = cues.filter((cue) => sounds[cue.sound]);
  const inputs = used.flatMap((cue) => ["-i", sounds[cue.sound]]);
  const graph = [
    "[1:a:0]loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000,aformat=channel_layouts=stereo,apad[voice]",
    ...used.map((cue, index) => {
      const ms = Math.round(cue.t * 1000);
      return `[${index + 2}:a]aresample=48000,aformat=channel_layouts=stereo,adelay=${ms}|${ms},volume=${cue.gain.toFixed(3)}[s${index}]`;
    }),
    `[voice]${used.map((_, index) => `[s${index}]`).join("")}amix=inputs=${used.length + 1}:normalize=0:duration=first:dropout_transition=0,alimiter=limit=0.89[a]`,
  ].join(";");
  await exec("ffmpeg", [
    "-v", "error", "-nostdin", "-y", "-i", visual, "-i", voiceSource, ...inputs,
    "-filter_complex", graph, "-map", "0:v:0", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
    "-shortest", "-movflags", "+faststart", output,
  ], { timeout: 180_000 });
  return used.length;
}
