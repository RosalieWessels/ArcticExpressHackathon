"use client";

import { Check, Hand, Info, Lightbulb, Loader2, Play, Square, Wrench } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, json, message } from "@/components/api";
import { Laurel } from "@/components/brand/ornaments";
import { revisionBrief } from "@/lib/suggestions/engine";
import { cn } from "@/lib/utils";
import type { Suggestion, SuggestionReport, SuggestionTarget } from "@/types";

const targetLabels: Record<SuggestionTarget, string> = {
  hook: "Hook", pacing: "Pacing", captions: "Captions", audio: "Sound", framing: "Framing", story: "Ending", length: "Length", visuals: "Visuals",
};
const severityLabels: Record<Suggestion["severity"], string> = { high: "Fix first", medium: "Worth fixing", low: "Polish" };
const measuredBy: Record<SuggestionReport["analysisSource"], string> = {
  worker: "Measured when this version rendered",
  server: "Measured from the file with FFmpeg",
  mock: "Demo measurements, not taken from this video",
};
// Shown one after another while the suggestions are worked out: measuring can take a few seconds.
const waitingLines = ["Measuring the video", "Finding the cuts", "Measuring the sound", "Checking the hook", "Writing it up"];

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

type Availability = { available: boolean; reason?: string; credits?: number };

/**
 * Suggestions for one finished version: a review built from the video's measurements. Each suggestion shows the
 * moment, the evidence and a fix. Fixes a revision can make are ticked by default and applied together; the rest
 * are steps for the creator. The review can also be read aloud while the video jumps to each moment.
 */
export function SuggestionsPanel({ jobId, version, editCost, report, onReport, onSeek, onFix, onCharged }: {
  jobId: string;
  version: number;
  editCost?: number;
  /** This version's last suggestions. The studio keeps them, so they survive switching versions. */
  report?: SuggestionReport;
  onReport: (jobId: string, report: SuggestionReport) => void;
  /** Shows the video at this second, paused. */
  onSeek: (seconds: number) => void;
  /** Starts a revision of this version with these instructions; resolves false when it could not start. */
  onFix: (instructions: string) => Promise<boolean>;
  /** Called after suggestions were worked out, which may have spent credits. */
  onCharged: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const [waiting, setWaiting] = useState(0);
  const [error, setError] = useState("");
  const [fixing, setFixing] = useState(false);
  /** Index of the part being read: -1 the headline, then suggestions, then the strength; null when silent. */
  const [reading, setReading] = useState<number | null>(null);
  const [canSpeak, setCanSpeak] = useState(false);
  const request = useRef<AbortController | null>(null);
  const [availability, setAvailability] = useState<Availability>();
  /** Suggestions chosen for the revision. */
  const [chosen, setChosen] = useState<Set<string>>(new Set());

  useEffect(() => {
    let cancelled = false;
    setAvailability(undefined);
    // A failed check leaves the button on; the request itself then explains any problem.
    api<Availability>(`/api/suggestions?assetId=${encodeURIComponent(jobId)}`)
      .then((result) => { if (!cancelled) setAvailability(result); })
      .catch(() => { if (!cancelled) setAvailability({ available: true }); });
    return () => { cancelled = true; };
  }, [jobId]);
  const unavailable = !report && availability?.available === false;

  // Every fix Atelier can apply starts ticked.
  useEffect(() => {
    setChosen(new Set((report?.suggestions ?? []).filter((item) => item.fix.mode === "apply").map((item) => item.id)));
  }, [report]);

  useEffect(() => setCanSpeak(typeof window !== "undefined" && "speechSynthesis" in window), []);

  // A different version: stop talking and forget a half-finished request.
  useEffect(() => {
    setError("");
    return () => {
      request.current?.abort();
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
      setReading(null);
      setLoading(false);
    };
  }, [jobId]);

  useEffect(() => {
    if (!loading) return;
    setWaiting(0);
    const timer = setInterval(() => setWaiting((index) => Math.min(index + 1, waitingLines.length - 1)), 1400);
    return () => clearInterval(timer);
  }, [loading]);

  const applicable = useMemo(() => (report?.suggestions ?? []).filter((item) => item.fix.mode === "apply"), [report]);
  const manualOnes = useMemo(() => (report?.suggestions ?? []).filter((item) => item.fix.mode === "manual"), [report]);
  const selected = applicable.filter((item) => chosen.has(item.id));

  async function review() {
    stopReading();
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError("");
    try {
      const result = await api<SuggestionReport>("/api/suggestions", { ...json({ assetId: jobId }), signal: controller.signal });
      if (controller.signal.aborted) return;
      onReport(jobId, result);
    } catch (failure) {
      if (!controller.signal.aborted) setError(message(failure));
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
        onCharged();
      }
    }
  }

  function stopReading() {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setReading(null);
  }

  function readAloud(current: SuggestionReport) {
    const synth = window.speechSynthesis;
    synth.cancel();
    const parts = [
      { index: -1, text: current.headline, at: null as number | null },
      ...current.suggestions.map((item, index) => ({ index, text: item.title, at: item.at })),
      ...(current.strengths[0] ? [{ index: current.suggestions.length, text: `Keep this: ${current.strengths[0]}`, at: null }] : []),
    ];
    parts.forEach((part, position) => {
      const utterance = new SpeechSynthesisUtterance(part.text);
      utterance.onstart = () => {
        setReading(part.index);
        if (part.at !== null) onSeek(part.at);
      };
      if (position === parts.length - 1) {
        utterance.onend = () => setReading(null);
        utterance.onerror = () => setReading(null);
      }
      synth.speak(utterance);
    });
  }

  function toggle(id: string) {
    setChosen((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function applyChosen() {
    const brief = revisionBrief(selected);
    if (!brief) return;
    stopReading();
    setFixing(true);
    const started = await onFix(brief);
    if (!started) setFixing(false);
  }

  const cost = availability?.credits;

  return (
    <section aria-labelledby="report-title">
      <div className="flex flex-col gap-3">
        <div>
          <h2 id="report-title" className="flex items-center gap-2 font-semibold">
            <Lightbulb size={16} className="text-ochre" aria-hidden="true" />Suggestions for version {version}
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">Measured from the video: what to fix in the hook, pacing, captions and sound, where, and how.</p>
        </div>
      </div>

      {unavailable && (
        <p className="mt-4 flex gap-2.5 rounded-md border border-border bg-muted px-3 py-2.5 text-sm text-muted-foreground">
          <Info size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          {availability?.reason}
        </p>
      )}

      {!report && !loading && !unavailable && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="button" onClick={review} disabled={!availability} className="flex items-center gap-1.5 rounded-full bg-lamp disabled:opacity-60 px-4 py-2 text-sm font-semibold text-ink hover:bg-[#d8b468]">
            <Lightbulb size={14} aria-hidden="true" />Get suggestions
          </button>
          {cost !== undefined && <span className="text-xs text-muted-foreground">{cost ? `${cost} credit${cost === 1 ? "" : "s"}` : "Free"}</span>}
        </div>
      )}

      {loading && (
        <p className="mt-4 flex items-center gap-2 text-sm text-ochre" aria-live="polite">
          <Loader2 size={14} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />{waitingLines[waiting]}…
        </p>
      )}

      {error && !loading && (
        <div role="alert" className="mt-4 flex flex-wrap items-center gap-3 text-sm text-destructive">
          {error}
          <button type="button" onClick={review} className="rounded-full border border-destructive/40 px-3 py-1 text-xs font-semibold hover:bg-destructive/10">Try again</button>
        </div>
      )}

      {report && !loading && (
        <div className="mt-5">
          <div className="flex items-start justify-between gap-3">
            <p className={cn("font-display text-[1.45rem] leading-[1.15] text-balance transition-colors", reading === -1 && "text-ochre")}>
              {report.headline}
            </p>
            <span className="shrink-0 rounded-full bg-ink/[0.06] px-2.5 py-1 text-sm font-semibold tabular-nums" aria-label={`Score ${report.score} out of 10`}>
              {report.score}/10
            </span>
          </div>
          <p className="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            <span>{measuredBy[report.analysisSource]}</span>
            {!report.coverage.transcript && <span>· no transcript</span>}
            {report.source === "claude" && <span>· written up by Claude</span>}
          </p>

          {canSpeak && (
            <div className="mt-3">
              {reading === null ? (
                <button type="button" onClick={() => readAloud(report)} className="flex items-center gap-1.5 rounded-full border border-input px-3 py-1.5 text-xs hover:bg-ink/[0.05]">
                  <Play size={12} aria-hidden="true" />Read it aloud
                </button>
              ) : (
                <button type="button" onClick={stopReading} className="flex items-center gap-1.5 rounded-full border border-lamp/50 px-3 py-1.5 text-xs text-ochre hover:bg-lamp/10">
                  <Square size={10} fill="currentColor" aria-hidden="true" />Stop
                </button>
              )}
            </div>
          )}

          {!report.suggestions.length && (
            <p className="mt-4 rounded-md border border-border bg-muted px-3 py-2.5 text-sm text-muted-foreground">Nothing the checks can measure needs fixing.</p>
          )}

          {applicable.length > 0 && (
            <div className="mt-5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Atelier can fix these</h3>
              <ul className="mt-1" aria-label="Fixes a revision can apply">
                {applicable.map((item) => (
                  <SuggestionRow key={item.id} item={item} reading={reading === report.suggestions.indexOf(item)} onSeek={onSeek}
                    control={(
                      <input type="checkbox" checked={chosen.has(item.id)} onChange={() => toggle(item.id)} aria-label={`Apply: ${item.title}`}
                        className="mt-1 size-4 shrink-0 accent-[var(--color-ink,#2b241d)]" />
                    )} />
                ))}
              </ul>
              <div className="sticky bottom-0 -mx-1 mt-2 flex flex-wrap items-center gap-3 bg-[var(--studio-panel,white)] px-1 py-2">
                <button type="button" onClick={applyChosen} disabled={fixing || !selected.length}
                  className="flex items-center gap-1.5 rounded-full bg-ink px-3.5 py-2 text-sm font-semibold text-card hover:bg-[#3a3128] disabled:opacity-50">
                  {fixing ? <Loader2 size={14} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Wrench size={14} aria-hidden="true" />}
                  Apply {selected.length} fix{selected.length === 1 ? "" : "es"}
                  {editCost !== undefined && <span className="font-normal text-card/70">{editCost} credits</span>}
                </button>
                <span className="text-xs text-muted-foreground">Starts a revision of version {version}.</span>
              </div>
            </div>
          )}

          {manualOnes.length > 0 && (
            <div className="mt-5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Do these yourself</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">The editor keeps your clip's timing, framing and sound, so these need a re-cut or re-export before you upload again.</p>
              <ul className="mt-1" aria-label="Fixes to make yourself">
                {manualOnes.map((item) => (
                  <SuggestionRow key={item.id} item={item} reading={reading === report.suggestions.indexOf(item)} onSeek={onSeek}
                    control={<Hand size={15} className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden="true" />} />
                ))}
              </ul>
            </div>
          )}

          {report.strengths.length > 0 && (
            <div className={cn("mt-4 border-t border-border pt-3 text-sm transition-colors", reading === report.suggestions.length ? "text-ochre" : "text-ink/70")}>
              <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <Laurel className="h-3.5 w-9 shrink-0" />Keep
              </p>
              <ul className="mt-1.5 grid gap-1">
                {report.strengths.map((text) => (
                  <li key={text} className="flex gap-2"><Check size={14} className="mt-0.5 shrink-0 text-ochre" aria-hidden="true" />{text}</li>
                ))}
              </ul>
            </div>
          )}

          {report.coverage.skipped.length > 0 && (
            <details className="mt-4 text-xs text-muted-foreground">
              <summary className="cursor-pointer select-none">Not checked ({report.coverage.skipped.length})</summary>
              <ul className="mt-1.5 grid gap-1 pl-1">
                {report.coverage.skipped.map((entry) => (
                  <li key={`${entry.target}-${entry.reason}`}><span className="font-semibold">{targetLabels[entry.target]}:</span> {entry.reason}</li>
                ))}
              </ul>
            </details>
          )}

          <div className="mt-4 text-xs">
            <button type="button" onClick={review} className="font-semibold text-muted-foreground hover:text-foreground">
              Check again{cost ? ` (${cost} credit${cost === 1 ? "" : "s"})` : ""}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function SuggestionRow({ item, reading, control, onSeek }: {
  item: Suggestion;
  reading: boolean;
  control: React.ReactNode;
  onSeek: (seconds: number) => void;
}) {
  return (
    <li className={cn("flex gap-3 border-t border-border py-3 transition-colors", reading && "bg-lamp/[0.06]")}>
      {control}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          <span className={cn("rounded-full px-2 py-0.5 font-semibold",
            item.severity === "high" ? "bg-destructive/10 text-destructive" : item.severity === "medium" ? "bg-lamp/15 text-ochre" : "bg-ink/[0.05] text-muted-foreground")}>
            {severityLabels[item.severity]}
          </span>
          <span className="text-muted-foreground">{targetLabels[item.target]}</span>
          {item.at !== null ? (
            <button type="button" onClick={() => onSeek(item.at!)} aria-label={`Show ${clock(item.at)} in the video`}
              className="rounded-md bg-ink/[0.05] px-1.5 py-0.5 tabular-nums text-ink/70 hover:bg-ink/[0.1] hover:text-foreground">
              {clock(item.at)}{item.end !== null && item.end > item.at ? `–${clock(item.end)}` : ""}
            </button>
          ) : <span className="text-muted-foreground">Whole video</span>}
          {item.check === "claude" && <span className="text-muted-foreground">Idea from Claude</span>}
        </div>
        <p className={cn("mt-1.5 font-semibold leading-snug transition-colors", reading ? "text-ochre" : "text-foreground")}>{item.title}</p>
        <p className="mt-0.5 text-sm text-ink/70">{item.detail}</p>
        <p className="mt-1 text-xs text-muted-foreground">{item.evidence}</p>
        <p className="mt-1.5 text-sm">
          <span className="text-muted-foreground">{item.fix.mode === "apply" ? "Atelier will: " : "You: "}</span>{item.fix.instruction}
        </p>
      </div>
    </li>
  );
}
