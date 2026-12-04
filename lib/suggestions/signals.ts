import type { CaptionPlan } from "@/worker/caption-plan";
import type { EditResult, MediaAnalysis, StyleFingerprint, VideoAsset } from "@/types";

/*
 * Signals: one normalized view of a video that every check reads. It joins what was measured (the
 * MediaAnalysis from the worker, the app's own FFmpeg pass, or the demo) with what Atelier knows it put in the
 * edit (the version's caption plan: hook title, opening motion, punch-ins, graphics, photos, B-roll). Checks never
 * read raw records, so a new data source only has to be mapped here.
 */

export type VisualKind = "cut" | "opening-motion" | "hook-title" | "punch-in" | "graphic" | "photo" | "cutaway";

export interface TimedWord { index: number; start: number; end: number; text: string }

export interface VideoSignals {
  assetKind: VideoAsset["kind"];
  measuredBy: MediaAnalysis["source"];
  durationSeconds: number;
  width?: number;
  height?: number;
  orientation?: "vertical" | "square" | "landscape";
  /** Undefined when not checked. */
  hasAudio?: boolean;
  loudnessLufs?: number;
  shots: { start: number; end: number }[];
  /** Speech lines; empty when the video was not transcribed. */
  transcript: { start: number; end: number; text: string }[];
  transcribed: boolean;
  /** Words with times estimated from their line (Whisper's word times are not stored), in spoken order. */
  words: TimedWord[];
  /** Quiet stretches, measured or derived from transcript gaps. Undefined when neither is known. */
  silences?: { start: number; end: number }[];
  /** When speech starts, when known. */
  firstSpeechAt?: number;
  /** Everything that changes on screen, in time order. */
  visualEvents: { at: number; kind: VisualKind }[];
  /** What the edit itself contains, when this is an Atelier version with a saved plan. */
  edit?: {
    plan: CaptionPlan;
    broll?: { sent: number; used: number };
    /** Plan items whose time could not be placed (no transcript). They still count, just without a time. */
    untimedEvents: number;
  };
  /** B-roll clips in the project that a revision could cut to. */
  brollAvailable: number;
  style?: StyleFingerprint;
}

const round = (value: number, places = 2) => Number(value.toFixed(places));

/** Splits each transcript line into words spread evenly over the line, so plan word indices can be placed in time. */
export function estimateWords(transcript: { start: number; end: number; text: string }[]): TimedWord[] {
  const words: TimedWord[] = [];
  for (const line of transcript) {
    const parts = line.text.split(/\s+/).filter(Boolean);
    const step = parts.length ? Math.max(0, line.end - line.start) / parts.length : 0;
    parts.forEach((text, offset) => words.push({
      index: words.length, text, start: round(line.start + step * offset), end: round(line.start + step * (offset + 1)),
    }));
  }
  return words;
}

/** Gaps in the speech: before the first line and between lines. */
function transcriptGaps(transcript: { start: number; end: number }[]) {
  const gaps: { start: number; end: number }[] = [];
  let previousEnd = 0;
  for (const line of transcript) {
    if (line.start - previousEnd > 0.05) gaps.push({ start: round(previousEnd), end: round(line.start) });
    previousEnd = Math.max(previousEnd, line.end);
  }
  return gaps;
}

const normalize = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/** Places the plan's visual items in time, using the words they are tied to. */
function planEvents(plan: CaptionPlan, words: TimedWord[], duration: number) {
  const events: { at: number; kind: VisualKind }[] = [];
  let untimed = 0;
  const atWord = (index: number, kind: VisualKind) => {
    const word = words[index];
    if (word && word.start <= duration) events.push({ at: word.start, kind });
    else untimed += 1;
  };
  if (plan.openingMotion && plan.openingMotion !== "none") events.push({ at: 0, kind: "opening-motion" });
  if (plan.openingLabel.trim()) events.push({ at: 0, kind: "hook-title" });
  for (const index of plan.punches ?? []) atWord(index, "punch-in");
  for (const cue of plan.graphics ?? []) atWord(cue.startWord, "graphic");
  for (const cutaway of plan.cutaways ?? []) atWord(cutaway.startWord, "cutaway");
  for (const picture of plan.pictures) {
    const target = normalize(picture.word);
    const word = target ? words.find((candidate) => normalize(candidate.text) === target) : undefined;
    if (word) events.push({ at: word.start, kind: "photo" });
    else untimed += 1;
  }
  return { events, untimed };
}

export function buildSignals(input: {
  asset: Pick<VideoAsset, "kind">;
  analysis: MediaAnalysis;
  result?: EditResult;
  brollAvailable: number;
  style?: StyleFingerprint;
}): VideoSignals {
  const { analysis, result } = input;
  const durationSeconds = analysis.durationSeconds ?? result?.durationSeconds ?? 0;
  const shots = (analysis.shots ?? []).filter((shot) => shot.end > shot.start);
  const transcript = (analysis.transcript ?? []).filter((line) => line.text.trim());
  const transcribed = transcript.length > 0;
  const words = estimateWords(transcript);
  const { width, height } = analysis;
  const orientation: VideoSignals["orientation"] = width && height
    ? (height > width * 1.1 ? "vertical" : width > height * 1.1 ? "landscape" : "square")
    : undefined;

  const silences = analysis.silences ?? (transcribed ? transcriptGaps(transcript) : undefined);
  const firstSpeechAt = transcribed
    ? transcript[0].start
    : analysis.hasAudio === false ? undefined
      : silences ? (silences[0] && silences[0].start < 0.15 ? silences[0].end : 0) : undefined;

  const visualEvents: { at: number; kind: VisualKind }[] = shots.slice(1).map((shot) => ({ at: shot.start, kind: "cut" }));
  const plan = result?.captions?.plan;
  let edit: VideoSignals["edit"];
  if (plan) {
    const placed = planEvents(plan, words, durationSeconds);
    visualEvents.push(...placed.events);
    edit = { plan, broll: result?.captions?.broll, untimedEvents: placed.untimed };
  }
  visualEvents.sort((a, b) => a.at - b.at);

  return {
    assetKind: input.asset.kind,
    measuredBy: analysis.source,
    durationSeconds,
    width, height, orientation,
    hasAudio: analysis.hasAudio ?? (analysis.loudnessLufs !== undefined ? true : undefined),
    loudnessLufs: analysis.loudnessLufs,
    shots, transcript, transcribed, words, silences, firstSpeechAt,
    visualEvents, edit,
    brollAvailable: input.brollAvailable,
    style: input.style,
  };
}

/** The longest stretch with nothing changing on screen, from the start to the end of the video. */
export function longestStatic(signals: Pick<VideoSignals, "visualEvents" | "durationSeconds">) {
  // Events closer than this are one moment (a cut and a punch-in on the same word).
  const times = [...new Set(signals.visualEvents.map((event) => round(event.at, 1)))].sort((a, b) => a - b);
  const marks = [0, ...times.filter((time) => time > 0 && time < signals.durationSeconds), signals.durationSeconds];
  let best = { start: 0, end: 0 };
  for (let index = 1; index < marks.length; index += 1) {
    if (marks[index] - marks[index - 1] > best.end - best.start) best = { start: marks[index - 1], end: marks[index] };
  }
  return { start: round(best.start, 1), end: round(best.end, 1), seconds: round(best.end - best.start, 1) };
}

/** Distinct on-screen changes after the opening frame, per minute. */
export function changesPerMinute(signals: Pick<VideoSignals, "visualEvents" | "durationSeconds">) {
  if (signals.durationSeconds <= 0) return 0;
  const moments = new Set(signals.visualEvents.filter((event) => event.at > 0.05).map((event) => round(event.at, 1)));
  return round((moments.size / signals.durationSeconds) * 60, 1);
}
