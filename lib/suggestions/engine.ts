import type { Benchmarks } from "@/lib/suggestions/benchmarks";
import type { VideoSignals } from "@/lib/suggestions/signals";
import type { EditorCapability, SuggestionCoverage, Suggestion, SuggestionTarget, SuggestionFix, SuggestionSeverity } from "@/types";

/*
 * The review engine. A check is a small, independent rule: it reads the signals, compares them with the
 * benchmarks, and returns findings (each with evidence, a moment and a fix) and the strengths it confirmed.
 * Checks are registered in lib/suggestions/checks/index.ts. Adding one is a new file and one line there.
 */

export interface CheckContext {
  signals: VideoSignals;
  benchmarks: Benchmarks;
  /** Benchmarks that came from the creator's own saved style, so a finding can say "your style". */
  personal: Set<keyof Benchmarks>;
}

export interface CheckResult {
  findings?: Suggestion[];
  /** A measured pass worth keeping, e.g. "Loudness −14.2 LUFS, on target". */
  strength?: string;
}

export interface Check {
  /** "<target>.<name>", e.g. "hook.first-change". Becomes the suggestion's id. */
  id: string;
  target: SuggestionTarget;
  /**
   * Checks whose findings make this one redundant: when any of them finds something, this check's findings are
   * dropped, so the revision brief never asks for the same change twice.
   */
  supersededBy?: string[];
  /** Returns why the check can't run on these signals, or undefined when it can. */
  unavailable?: (signals: VideoSignals) => string | undefined;
  run: (context: CheckContext) => CheckResult;
}

/* ---------- Capabilities ---------- */

/**
 * What each capability means to the editor. Shown to Claude so its instructions only ask for changes the
 * renderer supports, and used to phrase revision briefs.
 */
export const capabilityNotes: Record<EditorCapability, string> = {
  "captions": "Caption styling: size (compact, restrained, prominent, oversized), weight, 1–3 words per line, active-word highlight, phrase or single-word mode, outline, shadow or pill, case, colours, centre or lower layout, pop or fade motion.",
  "hook-title": "An opening title of 2–4 words over the first seconds.",
  "opening-motion": "A punch or glide zoom over the opening.",
  "punch-ins": "Quick 1.07x zooms on chosen words, at least 2.2 s apart.",
  "graphics": "Motion graphics tied to words: logo cards, counters, numbered steps, checkmarks, short labels, a call-to-action pill.",
  "photos": "Photo pop-ups of concrete things the speaker names.",
  "broll": "Cutaways to the creator's uploaded B-roll while the voice continues.",
};

/** Whether a revision of this video can use the capability. */
export function canApply(capability: EditorCapability, signals: VideoSignals) {
  if (capability === "broll") return signals.brollAvailable > 0;
  return true;
}

export const apply = (capability: EditorCapability, instruction: string): SuggestionFix => ({ mode: "apply", capability, instruction });
export const manual = (instruction: string): SuggestionFix => ({ mode: "manual", instruction });

/** A finding with the check's id and target filled in. */
export function finding(check: Pick<Check, "id" | "target">, fields: {
  severity: SuggestionSeverity;
  at?: number | null;
  end?: number | null;
  title: string;
  detail: string;
  evidence: string;
  fix: SuggestionFix;
  /** For checks that return several findings. */
  suffix?: string;
}): Suggestion {
  const round = (value: number | null | undefined) => (value === null || value === undefined ? null : Number(value.toFixed(1)));
  return {
    id: fields.suffix ? `${check.id}:${fields.suffix}` : check.id, check: check.id, target: check.target,
    severity: fields.severity, at: round(fields.at), end: round(fields.end),
    title: fields.title, detail: fields.detail, evidence: fields.evidence, fix: fields.fix,
  };
}

/* ---------- Running checks ---------- */

const severityRank: Record<SuggestionSeverity, number> = { high: 0, medium: 1, low: 2 };

export function bySeverity(a: Suggestion, b: Suggestion) {
  return severityRank[a.severity] - severityRank[b.severity] || (a.at ?? Infinity) - (b.at ?? Infinity);
}

export function runChecks(checks: Check[], context: CheckContext) {
  const findings: Suggestion[] = [];
  const strengths: string[] = [];
  const skipped: SuggestionCoverage["skipped"] = [];
  for (const check of checks) {
    const reason = check.unavailable?.(context.signals);
    if (reason) {
      if (!skipped.some((entry) => entry.target === check.target && entry.reason === reason)) skipped.push({ target: check.target, reason });
      continue;
    }
    try {
      const result = check.run(context);
      findings.push(...(result.findings ?? []));
      if (result.strength) strengths.push(result.strength);
    } catch (error) {
      // One broken rule must not sink the review.
      console.error(`Suggestion check ${check.id} failed:`, error instanceof Error ? error.message : error);
    }
  }
  const found = new Set(findings.map((item) => item.check));
  const kept = findings.filter((item) => {
    const check = checks.find((candidate) => candidate.id === item.check);
    return !check?.supersededBy?.some((id) => found.has(id));
  });
  return { findings: kept.sort(bySeverity), strengths, skipped };
}

/* ---------- Composition ---------- */

const penalty: Record<SuggestionSeverity, number> = { high: 2.5, medium: 1.25, low: 0.5 };

/** 1–10 from the findings: what the video needs, not an opinion. */
export function scoreFor(findings: Suggestion[]) {
  const lost = findings.reduce((total, item) => total + penalty[item.severity], 0);
  return Math.min(10, Math.max(1, Math.round(10 - lost)));
}

/** One revision brief from the chosen suggestions' apply-able fixes, in order. */
export function revisionBrief(suggestions: Pick<Suggestion, "fix">[]) {
  const steps = suggestions.flatMap((item) => (item.fix.mode === "apply" ? [item.fix.instruction.trim()] : []));
  if (!steps.length) return "";
  return `Make these changes and keep everything else as it is.\n${steps.map((step, index) => `${index + 1}. ${step}`).join("\n")}`;
}

const targetNames: Record<SuggestionTarget, string> = {
  hook: "the hook", pacing: "pacing", captions: "captions", audio: "sound", framing: "framing", story: "the ending", length: "length", visuals: "visuals",
};

/** A plain headline and voiceover from the findings, for when no language model writes them. */
export function plainSummary(findings: Suggestion[], strengths: string[], score: number) {
  const areas = [...new Set(findings.filter((item) => item.severity !== "low").map((item) => targetNames[item.target]))];
  // The score is shown beside the headline, so the headline says what to do.
  const headline = !findings.length
    ? "Nothing measurable to fix. Post it."
    : areas.length
      ? `Fix ${list(areas.slice(0, 3))} before you post.`
      : `Close. ${findings.length} small tweak${findings.length === 1 ? "" : "s"} left.`;
  const voiceover = [
    `${score} out of 10. ${headline}`,
    ...findings.slice(0, 4).map((item) => `${item.title}. ${item.fix.mode === "apply" ? "Atelier can fix this." : item.fix.instruction}`),
    ...(strengths.length ? [`Keep this: ${strengths[0]}`] : []),
  ].join(" ");
  return { headline, voiceover };
}

function list(items: string[]) {
  return items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

/** "0:03" style, for timestamps inside sentences. */
export function clock(seconds: number) {
  const whole = Math.max(0, seconds);
  return `${Math.floor(whole / 60)}:${(whole % 60).toFixed(1).padStart(4, "0")}`;
}

export const seconds = (value: number) => `${Number(value.toFixed(1))} s`;
