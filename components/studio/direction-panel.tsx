"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Check, ChevronDown, Loader2, Plus, Search, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Button } from "@/components/ui/button";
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
const ease = [0.16, 1, 0.3, 1] as const;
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
    <form onSubmit={submit} className="flex h-full flex-col gap-4">
      <div>
        <div className="flex min-h-7 items-center justify-between gap-3">
          <label htmlFor="studio-prompt" className="text-sm font-semibold">
            {revising ? `What should change in version ${revising}?` : "Describe your video"}
          </label>
          {revising && (
            <button type="button" onClick={onCancelRevision} className="rounded-sm px-1.5 py-0.5 text-[0.8125rem] text-muted-foreground hover:bg-secondary hover:text-ink">Cancel</button>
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
          className="studio-field mt-1.5 resize-none px-3 py-2.5 leading-relaxed"
        />
        <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Add to the description">
          {(revising ? revisionChips : editChips).map((chip) => (
            <li key={chip}>
              <button type="button" onClick={() => addChip(chip)} className="flex min-h-7 items-center gap-1 rounded-sm border border-border bg-card px-2 text-[0.8125rem] text-muted-foreground transition-colors hover:border-input hover:bg-secondary hover:text-ink">
                <Plus size={12} aria-hidden="true" className="opacity-60" />{chip}
              </button>
            </li>
          ))}
        </ul>
      </div>

      {!revising && (
        <div className="border-t border-border pt-3">
          <button type="button" onClick={() => setShowScript((value) => !value)} aria-expanded={showScript} className="-mx-1.5 flex min-h-9 w-[calc(100%+0.75rem)] items-center justify-between rounded-md px-1.5 text-sm font-semibold transition-colors hover:bg-muted/70">
            Script
            <span className="flex items-center gap-2 font-normal">
              <span className={cn("rounded-sm px-1.5 py-px text-xs", script.trim() ? "bg-aurora/10 text-aurora" : "bg-muted text-muted-foreground")}>{script.trim() ? "Added" : "Optional"}</span>
              <ChevronDown size={15} className={cn("text-muted-foreground transition-transform duration-200", showScript && "rotate-180")} aria-hidden="true" />
            </span>
          </button>
          <AnimatePresence initial={false}>
            {showScript && (
              <motion.div
                key="script"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.22, ease }}
                className="-mx-1 overflow-hidden px-1"
              >
                <textarea
                  value={script}
                  onChange={(event) => setScript(event.target.value)}
                  rows={4}
                  maxLength={10000}
                  aria-label="Script"
                  placeholder="Paste what you say, so captions and cuts follow it exactly."
                  className="studio-field mb-1 mt-2 resize-y px-3 py-2.5 leading-relaxed"
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {!revising && (
        <div className="border-t border-border pt-3">
          <p className="text-sm font-semibold">Research</p>
          <p className="mt-0.5 text-[0.8125rem] text-muted-foreground">Find sources so facts in the video are backed up. Search by Keenable.</p>
          <div className="studio-field mt-2 flex h-9 items-center gap-2 pl-2.5 pr-1">
            <Search size={14} className="shrink-0 text-muted-foreground" aria-hidden="true" />
            <input
              value={topic}
              onChange={(event) => setTopic(event.target.value)}
              onKeyDown={(event) => { if (event.key === "Enter") void search(event); }}
              maxLength={300}
              aria-label="Research topic"
              placeholder="Topic, e.g. GitHub Student Pack"
              className="min-w-0 flex-1 bg-transparent py-1 text-sm text-ink focus:outline-none"
            />
            <button type="button" onClick={search} disabled={searching || !topic.trim()} className="grid h-7 min-w-12 place-items-center rounded-[6px] bg-secondary px-2.5 text-[0.8125rem] font-medium text-ink transition-colors hover:bg-[#e6e0d4] disabled:opacity-40">
              {searching ? <Loader2 size={13} className="animate-spin" aria-label="Searching" /> : "Find"}
            </button>
          </div>
          {researchError && <p role="alert" className="mt-2 text-[0.8125rem] text-destructive">{researchError}</p>}
          {research && (
            <ul className="-mx-1.5 mt-2">
              {research.sources.map((source, index) => {
                const on = picked.has(source.url);
                return (
                  <motion.li key={source.url} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, delay: Math.min(index, 6) * 0.03, ease }}>
                    <button
                      type="button"
                      onClick={() => setPicked((current) => { const next = new Set(current); if (on) next.delete(source.url); else next.add(source.url); return next; })}
                      aria-pressed={on}
                      className="flex w-full items-start gap-2.5 rounded-md px-1.5 py-1.5 text-left transition-colors hover:bg-muted/70"
                    >
                      <span className={cn("mt-0.5 grid size-4 shrink-0 place-items-center rounded-[4px] border transition-colors", on ? "border-cobalt bg-cobalt text-white" : "border-input bg-card")}>
                        {on && <Check size={11} strokeWidth={3} />}
                      </span>
                      <span title={source.title} className={cn("line-clamp-2 text-sm leading-snug", on ? "text-ink" : "text-muted-foreground")}>{source.title}</span>
                    </button>
                  </motion.li>
                );
              })}
              <li className="px-1.5 pt-1">
                <button type="button" onClick={() => { setResearch(undefined); setPicked(new Set()); }} className="flex items-center gap-1 rounded-sm py-0.5 text-[0.8125rem] text-muted-foreground hover:text-ink">
                  <X size={12} aria-hidden="true" />Clear sources
                </button>
              </li>
            </ul>
          )}
        </div>
      )}

      <div className="mt-auto pt-2">
        <dl className="divide-y divide-border rounded-lg border border-border bg-[#fbfaf7] text-sm">
          <div className="flex min-h-9 items-center justify-between gap-3 px-3"><dt className="text-muted-foreground">Style</dt><dd className="truncate text-right font-medium">{styleName ?? "From your description"}</dd></div>
          {styleLibrary && (
            <div className="flex min-h-9 items-center justify-between gap-3 px-3">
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
                    <span className="tabular-nums text-muted-foreground">Match {styleLibrary.count}</span>
                    <span className={cn("relative h-5 w-9 rounded-full transition-colors", styleLibrary.enabled ? "bg-aurora" : "bg-input")}>
                      <span className={cn("absolute top-0.5 size-4 rounded-full bg-white shadow-[0_1px_2px_rgb(23_20_15/0.25)] transition-[left] duration-200", styleLibrary.enabled ? "left-[18px]" : "left-0.5")} />
                    </span>
                  </button>
                ) : (
                  <a href="/library" className="text-sm font-medium text-cobalt underline decoration-cobalt/30 underline-offset-4 hover:decoration-cobalt">Add references</a>
                )}
              </dd>
            </div>
          )}
          <div className="flex min-h-9 items-center justify-between gap-3 px-3"><dt className="text-muted-foreground">Cost</dt><dd className="text-muted-foreground"><span className="font-medium tabular-nums text-ochre">{editCost ?? "…"}</span> credits</dd></div>
          <div className="flex min-h-9 items-center justify-between gap-3 px-3"><dt className="text-muted-foreground">Balance</dt><dd className="text-muted-foreground"><span className={cn("font-medium tabular-nums", short ? "text-destructive" : "text-ochre")}>{credits ?? "…"}</span> credits</dd></div>
        </dl>
        <Button
          type="submit"
          disabled={submitting || Boolean(blockedReason) || short || !prompt.trim()}
          className="mt-3 min-h-10 w-full"
        >
          {submitting && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
          {revising ? `Queue revision of version ${revising}` : "Start edit"}
        </Button>
        <p className="mt-2 min-h-4 text-center text-[0.8125rem] text-muted-foreground">
          {blockedReason ?? (short ? "Not enough credits. Add a pack on the Projects page." : "Credits come back if the edit fails.")}
        </p>
      </div>
    </form>
  );
}
