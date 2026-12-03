"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Check, ChevronDown, Loader2, Search, X } from "lucide-react";
import { api, json, message } from "@/components/api";
import { cn } from "@/lib/utils";
import type { ResearchContext } from "@/types";
import type { StudioPrefill } from "./prefill";

const editChips = [
  "Word-by-word captions",
  "Rounded white caption cards",
  "Yellow emphasis on the active word",
  "Fade in each caption",
  "Show pictures of what I mention",
];
const revisionChips = ["Bigger captions", "Use shorter caption phrases", "Remove the opening label", "Show pictures of what I mention"];

export interface DirectionInput {
  prompt: string;
  script?: string;
  researchContext?: ResearchContext;
}

export function DirectionPanel({ revising, styleName, credits, editCost, blockedReason, submitting, prompt, onPromptChange, initial, styleLibrary, onSubmit, onCancelRevision }: {
  /** Version number being revised, if any. */
  revising?: number;
  styleName?: string;
  credits?: number;
  editCost?: number;
  /** Why the edit can't start yet, shown instead of enabling the button. */
  blockedReason?: string;
  submitting: boolean;
  prompt: string;
  onPromptChange: (prompt: string) => void;
  /** A starting brief, e.g. from a headline on the Ideas page. */
  initial?: StudioPrefill;
  /** The creator's style library: how many references, and whether this edit matches them. */
  styleLibrary?: { count: number; enabled: boolean; onToggle: (enabled: boolean) => void };
  onSubmit: (input: DirectionInput) => Promise<boolean>;
  onCancelRevision: () => void;
}) {
  const [script, setScript] = useState("");
  const [showScript, setShowScript] = useState(false);
  const [topic, setTopic] = useState("");
  const [research, setResearch] = useState<ResearchContext>();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [searching, setSearching] = useState(false);
  const [researchError, setResearchError] = useState("");

  // Attach the research once when the studio opens from a headline. The prompt is set by Studio.
  useEffect(() => {
    if (!initial?.researchContext?.sources.length) return;
    setResearch(initial.researchContext);
    setTopic(initial.researchContext.topic);
    setPicked(new Set(initial.researchContext.sources.map((source) => source.url)));
  }, [initial]);

  const addChip = (chip: string) => {
    const current = prompt.trim();
    onPromptChange((current ? `${current.replace(/[.]?$/, ".")} ${chip}.` : `${chip}.`).slice(0, 3500));
  };
  const short = credits !== undefined && editCost !== undefined && credits < editCost;

  async function search(event: FormEvent) {
    event.preventDefault();
    if (!topic.trim()) return;
    setSearching(true);
    setResearchError("");
    try {
      const result = await api<ResearchContext>("/api/research", json({ topic }));
      setResearch(result);
      setPicked(new Set(result.sources.map((source) => source.url)));
    } catch (failure) {
      setResearchError(message(failure));
    } finally {
      setSearching(false);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const sources = research?.sources.filter((source) => picked.has(source.url)) ?? [];
    const done = await onSubmit({
      prompt,
      script: script.trim() || undefined,
      researchContext: research && sources.length ? { ...research, sources } : undefined,
    });
    if (done) onPromptChange("");
  }

  return (
    <form onSubmit={submit} className="flex h-full flex-col gap-5">
      <div>
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor="studio-prompt" className="text-sm font-semibold">
            {revising ? `What should change in version ${revising}?` : "Describe your video"}
          </label>
          {revising && (
            <button type="button" onClick={onCancelRevision} className="text-xs text-muted-foreground hover:text-ink">Cancel</button>
          )}
        </div>
        <textarea
          id="studio-prompt"
          value={prompt}
          onChange={(event) => onPromptChange(event.target.value)}
          rows={6}
          maxLength={3500}
          required
          placeholder={revising
            ? "For example: make the captions bigger and use a soft fade."
            : "For example: match my references, make the captions white, and highlight the spoken word in yellow."}
          className="mt-2 w-full resize-none rounded-xl border border-input bg-white/70 px-3.5 py-3 text-[0.95rem] leading-relaxed text-ink placeholder:text-ink/40 focus:border-ink/40 focus:outline-none"
        />
        <ul className="mt-2.5 flex flex-wrap gap-1.5" aria-label="Add to the description">
          {(revising ? revisionChips : editChips).map((chip) => (
            <li key={chip}>
              <button type="button" onClick={() => addChip(chip)} className="rounded-full border border-input px-2.5 py-1 text-xs text-ink/75 transition-colors hover:border-ink/40 hover:bg-ink/[0.05] hover:text-ink">
                {chip}
              </button>
            </li>
          ))}
        </ul>
      </div>

      {!revising && (
        <div className="border-t border-border pt-4">
          <button type="button" onClick={() => setShowScript((value) => !value)} aria-expanded={showScript} className="flex w-full items-center justify-between text-sm font-semibold">
            Script <span className="flex items-center gap-1 text-xs font-normal text-muted-foreground">{script.trim() ? "Added" : "Optional"}<ChevronDown size={14} className={cn("transition-transform", showScript && "rotate-180")} aria-hidden="true" /></span>
          </button>
          {showScript && (
            <textarea
              value={script}
              onChange={(event) => setScript(event.target.value)}
              rows={4}
              maxLength={10000}
              aria-label="Script"
              placeholder="Paste what you say, so captions and cuts follow it exactly."
              className="mt-2 w-full resize-y rounded-xl border border-input bg-white/70 px-3.5 py-3 text-sm leading-relaxed text-ink placeholder:text-ink/40 focus:border-ink/40 focus:outline-none"
            />
          )}
        </div>
      )}

      {!revising && (
        <div className="border-t border-border pt-4">
          <p className="text-sm font-semibold">Research</p>
          <p className="mt-0.5 text-xs text-muted-foreground">Find sources so facts in the video are backed up. Search by Keenable.</p>
          <div className="mt-2 flex items-center gap-2 rounded-full border border-input bg-white/70 py-1 pl-3.5 pr-1 focus-within:border-ink/40">
            <Search size={14} className="shrink-0 text-muted-foreground" aria-hidden="true" />
            <input
              value={topic}
              onChange={(event) => setTopic(event.target.value)}
              onKeyDown={(event) => { if (event.key === "Enter") void search(event); }}
              maxLength={300}
              aria-label="Research topic"
              placeholder="Topic, e.g. GitHub Student Pack"
              className="min-w-0 flex-1 bg-transparent py-1.5 text-sm text-ink placeholder:text-ink/40 focus:outline-none"
            />
            <button type="button" onClick={search} disabled={searching || !topic.trim()} className="rounded-full bg-ink/[0.08] px-3 py-1.5 text-xs font-semibold hover:bg-ink/15 disabled:opacity-40">
              {searching ? <Loader2 size={13} className="animate-spin" aria-label="Searching" /> : "Find"}
            </button>
          </div>
          {researchError && <p role="alert" className="mt-2 text-xs text-destructive">{researchError}</p>}
          {research && (
            <ul className="mt-2">
              {research.sources.map((source) => {
                const on = picked.has(source.url);
                return (
                  <li key={source.url} className="border-t border-border first:border-t-0">
                    <button
                      type="button"
                      onClick={() => setPicked((current) => { const next = new Set(current); if (on) next.delete(source.url); else next.add(source.url); return next; })}
                      aria-pressed={on}
                      className="flex w-full items-start gap-2.5 py-2 text-left"
                    >
                      <span className={cn("mt-0.5 grid size-4 shrink-0 place-items-center rounded border", on ? "border-aurora bg-aurora text-night" : "border-ink/30")}>
                        {on && <Check size={11} strokeWidth={3} />}
                      </span>
                      <span title={source.title} className={cn("line-clamp-2 text-sm leading-snug", on ? "text-ink" : "text-muted-foreground")}>{source.title}</span>
                    </button>
                  </li>
                );
              })}
              <li className="pt-1">
                <button type="button" onClick={() => { setResearch(undefined); setPicked(new Set()); }} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-ink">
                  <X size={12} aria-hidden="true" />Clear sources
                </button>
              </li>
            </ul>
          )}
        </div>
      )}

      <div className="mt-auto border-t border-border pt-4">
        <dl className="flex flex-col gap-1.5 text-sm">
          <div className="flex justify-between"><dt className="text-muted-foreground">Style</dt><dd className="truncate text-right">{styleName ?? "From your description"}</dd></div>
          {styleLibrary && (
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted-foreground">Style library</dt>
              <dd>
                {styleLibrary.count > 0 ? (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={styleLibrary.enabled}
                    onClick={() => styleLibrary.onToggle(!styleLibrary.enabled)}
                    className="flex items-center gap-2 text-sm"
                  >
                    <span className="tabular-nums text-ink/75">Match {styleLibrary.count}</span>
                    <span className={cn("relative h-5 w-9 rounded-full transition-colors", styleLibrary.enabled ? "bg-aurora" : "bg-ink/20")}>
                      <span className={cn("absolute top-0.5 size-4 rounded-full bg-white transition-[left]", styleLibrary.enabled ? "left-[18px]" : "left-0.5")} />
                    </span>
                  </button>
                ) : (
                  <a href="/library" className="text-sm text-ink/75 underline underline-offset-4 hover:text-ink">Add references</a>
                )}
              </dd>
            </div>
          )}
          <div className="flex justify-between"><dt className="text-muted-foreground">Cost</dt><dd className="tabular-nums">{editCost ?? "…"} credits</dd></div>
          <div className="flex justify-between"><dt className="text-muted-foreground">Balance</dt><dd className={cn("tabular-nums", short && "text-ochre")}>{credits ?? "…"} credits</dd></div>
        </dl>
        <button
          type="submit"
          disabled={submitting || Boolean(blockedReason) || short || !prompt.trim()}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-ink px-4 py-3 text-sm font-semibold text-card transition-colors hover:bg-[#3a3128] disabled:cursor-not-allowed disabled:opacity-40"
        >
          {submitting && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
          {revising ? `Queue revision of version ${revising}` : "Start edit"}
        </button>
        <p className="mt-2 min-h-4 text-center text-xs text-muted-foreground">
          {blockedReason ?? (short ? "Not enough credits. Add a pack on the Projects page." : "Credits come back if the edit fails.")}
        </p>
      </div>
    </form>
  );
}
