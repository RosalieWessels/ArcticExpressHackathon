"use client";

import { Flame, Info, Loader2, Play, Square, Wrench } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, json, message } from "@/components/api";
import { Laurel } from "@/components/brand/ornaments";
import { cn } from "@/lib/utils";
import { roastHeats, type Roast, type RoastHeat, type RoastLine } from "@/types";

const heatLabels: Record<RoastHeat, string> = { "mild": "Mild", "medium": "Medium", "extra-crispy": "Extra crispy" };
const targetLabels: Record<RoastLine["target"], string> = {
  hook: "Hook", pacing: "Pacing", captions: "Captions", audio: "Sound", framing: "Framing", story: "Story", length: "Length",
};
// Shown one after another while the roast is written: measuring can take a few seconds.
const waitingLines = ["Watching your video", "Counting the cuts", "Measuring the sound", "Writing the jokes"];

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

/**
 * Roast mode for one finished version: pick a heat, get a funny, honest review with a fix for every line,
 * hear it read aloud while the video jumps to each moment, and start a revision that applies the fixes.
 */
export function RoastPanel({ jobId, version, editCost, roast, onRoast, onSeek, onFix, onCharged }: {
  jobId: string;
  version: number;
  editCost?: number;
  /** This version's last roast. The studio keeps it, so it survives switching versions. */
  roast?: Roast;
  onRoast: (jobId: string, roast: Roast) => void;
  /** Shows the video at this second, paused, so the roast can be heard over it. */
  onSeek: (seconds: number) => void;
  /** Starts a revision of this version with the roast's fixes; resolves false when it could not start. */
  onFix: (instructions: string) => Promise<boolean>;
  /** Called after a roast, which may have spent credits. */
  onCharged: () => void;
}) {
  const [heat, setHeat] = useState<RoastHeat>("medium");
  const [loading, setLoading] = useState(false);
  const [waiting, setWaiting] = useState(0);
  const [error, setError] = useState("");
  const [fixing, setFixing] = useState(false);
  /** Index of the line being read: -1 the headline, roasts.length the compliment, null when silent. */
  const [reading, setReading] = useState<number | null>(null);
  const [canSpeak, setCanSpeak] = useState(false);
  const request = useRef<AbortController | null>(null);
  /** Whether this version can be roasted: undefined while checking. Versions edited before measuring was added can't be. */
  const [availability, setAvailability] = useState<{ available: boolean; reason?: string }>();

  useEffect(() => {
    let cancelled = false;
    setAvailability(undefined);
    // A failed check leaves the button on; the roast itself then explains any problem.
    api<{ available: boolean; reason?: string }>(`/api/roast?assetId=${encodeURIComponent(jobId)}`)
      .then((result) => { if (!cancelled) setAvailability(result); })
      .catch(() => { if (!cancelled) setAvailability({ available: true }); });
    return () => { cancelled = true; };
  }, [jobId]);
  const unavailable = !roast && availability?.available === false;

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
    const timer = setInterval(() => setWaiting((index) => Math.min(index + 1, waitingLines.length - 1)), 1600);
    return () => clearInterval(timer);
  }, [loading]);

  async function roastIt() {
    stopReading();
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError("");
    try {
      const result = await api<Roast>("/api/roast", { ...json({ assetId: jobId, heat }), signal: controller.signal });
      if (controller.signal.aborted) return;
      onRoast(jobId, result);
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

  function readAloud(current: Roast) {
    const synth = window.speechSynthesis;
    synth.cancel();
    const parts = [
      { index: -1, text: current.headline, at: null as number | null },
      ...current.roasts.map((line, index) => ({ index, text: line.line, at: line.at })),
      { index: current.roasts.length, text: `But honestly: ${current.compliment}`, at: null },
    ];
    parts.forEach((part, position) => {
      const utterance = new SpeechSynthesisUtterance(part.text);
      utterance.rate = current.heat === "extra-crispy" ? 1.08 : 1;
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

  async function fixIt(current: Roast) {
    stopReading();
    setFixing(true);
    const started = await onFix(current.fixInstructions);
    if (!started) setFixing(false);
  }

  return (
    <section aria-labelledby="roast-title">
      <div className="flex flex-col gap-3">
        <div className="pr-9">
          <h2 id="roast-title" className="flex items-center gap-2 font-semibold">
            <Flame size={16} className="text-ochre" aria-hidden="true" />Roast version {version}
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">A brutally honest review of the edit, with a fix for every line.</p>
        </div>
        {!unavailable && <fieldset className="flex self-start rounded-full border border-border p-0.5">
          <legend className="sr-only">Heat</legend>
          {roastHeats.map((level, index) => (
            <label key={level} className={cn(
              "flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-lamp",
              heat === level ? "bg-lamp/15 text-ochre" : "text-muted-foreground hover:text-foreground",
            )}>
              <input type="radio" name="roast-heat" value={level} checked={heat === level} onChange={() => setHeat(level)} className="sr-only" />
              <span className="flex" aria-hidden="true">
                {Array.from({ length: index + 1 }, (_, flame) => <Flame key={flame} size={11} className="-mx-px" />)}
              </span>
              {heatLabels[level]}
            </label>
          ))}
        </fieldset>}
      </div>

      {unavailable && (
        <p className="mt-4 flex gap-2.5 rounded-md border border-border bg-muted px-3 py-2.5 text-sm text-muted-foreground">
          <Info size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          {availability?.reason}
        </p>
      )}

      {!roast && !loading && !unavailable && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="button" onClick={roastIt} disabled={!availability} className="flex items-center gap-1.5 rounded-full bg-lamp disabled:opacity-60 px-4 py-2 text-sm font-semibold text-ink hover:bg-[#d8b468]">
            <Flame size={14} aria-hidden="true" />Roast it
          </button>
          <span className="text-xs text-muted-foreground" title="Measuring a video for the first time costs 1 credit, and a roast written by Claude costs 1.">Up to 2 credits</span>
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
          <button type="button" onClick={roastIt} className="rounded-full border border-destructive/40 px-3 py-1 text-xs font-semibold hover:bg-destructive/10">Try again</button>
        </div>
      )}

      {roast && !loading && (
        <div className="mt-5">
          <p className={cn(
            "font-display text-[1.6rem] leading-[1.15] text-balance transition-colors",
            reading === -1 && "text-ochre",
          )}>
            {roast.headline}
          </p>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">{heatLabels[roast.heat]} heat, {roast.score} out of 10</p>
            <div className="flex flex-wrap gap-2">
              {canSpeak && (reading === null ? (
                <button type="button" onClick={() => readAloud(roast)} className="flex items-center gap-1.5 rounded-full border border-input px-3.5 py-2 text-sm hover:bg-ink/[0.05]">
                  <Play size={14} aria-hidden="true" />Play roast
                </button>
              ) : (
                <button type="button" onClick={stopReading} className="flex items-center gap-1.5 rounded-full border border-lamp/50 px-3.5 py-2 text-sm text-ochre hover:bg-lamp/10">
                  <Square size={12} fill="currentColor" aria-hidden="true" />Stop
                </button>
              ))}
              <button type="button" onClick={() => fixIt(roast)} disabled={fixing} className="flex items-center gap-1.5 rounded-full bg-ink px-3.5 py-2 text-sm font-semibold text-card hover:bg-[#3a3128] disabled:opacity-60">
                {fixing ? <Loader2 size={14} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Wrench size={14} aria-hidden="true" />}
                Fix it{editCost !== undefined && <span className="font-normal text-card/70">{editCost} credits</span>}
              </button>
            </div>
          </div>

          <ol className="mt-4" aria-label="Roast lines">
            {roast.roasts.map((line, index) => (
              <li key={index} className={cn(
                "grid grid-cols-[4.25rem_minmax(0,1fr)] gap-x-3 border-t border-border py-3 transition-colors",
                reading === index && "bg-lamp/[0.06]",
              )}>
                {line.at === null ? (
                  <span className="pt-0.5 text-xs text-muted-foreground">Whole video</span>
                ) : (
                  <button type="button" onClick={() => onSeek(line.at!)} aria-label={`Show ${clock(line.at)} in the video`}
                    className="h-fit w-fit rounded-md bg-ink/[0.05] px-1.5 py-0.5 text-xs tabular-nums text-ink/70 hover:bg-ink/[0.1] hover:text-foreground">
                    {clock(line.at)}
                  </button>
                )}
                <div>
                  <p className={cn("leading-snug transition-colors", reading === index ? "text-ochre" : "text-foreground")}>
                    <span className="sr-only">{targetLabels[line.target]}: </span>{line.line}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">{targetLabels[line.target]}: {line.evidence}</p>
                  <p className="mt-1.5 text-sm text-ink/70"><span className="text-muted-foreground">Fix:</span> {line.fix}</p>
                </div>
              </li>
            ))}
          </ol>

          <p className={cn("flex items-start gap-2.5 border-t border-border pt-3 text-sm transition-colors", reading === roast.roasts.length ? "text-ochre" : "text-ink/70")}>
            <Laurel className="mt-0.5 h-3.5 w-9 shrink-0" />
            <span><span className="text-muted-foreground">Keep:</span> {roast.compliment}</span>
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <button type="button" onClick={roastIt} className="font-semibold text-muted-foreground hover:text-foreground">
              Roast again at {heatLabels[heat].toLowerCase()} heat
            </button>
            {roast.analysisSource === "mock" && <span>Demo measurements, not taken from this video.</span>}
          </div>
        </div>
      )}
    </section>
  );
}
