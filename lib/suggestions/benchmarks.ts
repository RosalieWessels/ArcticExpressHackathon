import type { StyleFingerprint } from "@/types";

/*
 * The targets every check measures against, in one place. The defaults are the editor's own rules
 * (worker/skills/reel-editing.md and worker/editing-rules.ts), so a review never asks for something the
 * editor itself would not do. When the project has a saved style, the creator's own measured numbers replace
 * the matching defaults: their style is the benchmark, not a generic one.
 */

export interface Benchmarks {
  /** Something should change on screen by this second (reel-editing.md: hook in the first 1–3 s). */
  hookSeconds: number;
  /** Speech should start by this second. */
  firstWordsSeconds: number;
  /** Longest stretch with nothing changing on screen (reel-editing.md: change something every 2–5 s). */
  maxStaticSeconds: number;
  /** On-screen changes per minute: cuts, punch-ins, graphics, photos, cutaways. */
  changesPerMinute: number;
  /** A pause longer than this inside the speech reads as dead air (reel-editing.md trims to ~0.15 s; 0.8 s is clearly audible). */
  maxPauseSeconds: number;
  /** Spoken words per second below which delivery drags. About 120 words a minute. */
  minWordsPerSecond: number;
  /** Integrated loudness target and tolerance (reel-editing.md: −14 LUFS). */
  loudnessLufs: number;
  loudnessToleranceLu: number;
  /** Ideal and maximum length (reel-editing.md: target 30–45 s). */
  idealSeconds: [number, number];
  maxSeconds: number;
  /** Shortest side of the frame, in pixels, for a sharp vertical upload. */
  minShortSidePx: number;
  /** A call to action should land in the last this-many seconds. */
  ctaWindowSeconds: number;
  /** Caption sizes that read on a phone (worker caption scales). */
  readableCaptionScales: string[];
  aspect: "9:16" | "1:1" | "16:9";
}

export const defaultBenchmarks: Benchmarks = {
  hookSeconds: 2,
  firstWordsSeconds: 1,
  maxStaticSeconds: 5,
  changesPerMinute: 12,
  maxPauseSeconds: 0.8,
  minWordsPerSecond: 2,
  loudnessLufs: -14,
  loudnessToleranceLu: 2,
  idealSeconds: [30, 45],
  maxSeconds: 60,
  minShortSidePx: 1080,
  ctaWindowSeconds: 6,
  readableCaptionScales: ["prominent", "oversized"],
  aspect: "9:16",
};

/** The benchmarks for one video, with the names of the ones taken from the creator's own style. */
export function benchmarksFor(style: StyleFingerprint | undefined): { values: Benchmarks; personal: Set<keyof Benchmarks> } {
  const values = { ...defaultBenchmarks };
  const personal = new Set<keyof Benchmarks>();
  if (!style) return { values, personal };
  const use = <K extends keyof Benchmarks>(key: K, value: Benchmarks[K] | undefined, valid: boolean) => {
    if (value === undefined || !valid) return;
    values[key] = value;
    personal.add(key);
  };
  use("hookSeconds", style.hookSeconds, style.hookSeconds > 0 && style.hookSeconds < 10);
  // The creator's own pace, with headroom: a review only flags clearly slower than their usual.
  use("changesPerMinute", Math.round(style.cutsPerMinute * 0.75), style.cutsPerMinute > 0);
  use("maxStaticSeconds", Math.max(2, Math.round(style.avgShotSeconds * 2 * 10) / 10), style.avgShotSeconds > 0);
  if (style.typicalLengthSeconds > 0) {
    use("maxSeconds", Math.round(style.typicalLengthSeconds * 1.5), true);
    values.idealSeconds = [Math.round(style.typicalLengthSeconds * 0.8), Math.round(style.typicalLengthSeconds * 1.2)];
  }
  use("aspect", style.aspect, true);
  return { values, personal };
}
