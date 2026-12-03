"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AlertCircle, Check, Loader2, Pause, Play, Plus, X } from "lucide-react";
import { PageHeader, SectionHeader } from "@/components/home/page-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { ago, intervalLabels, maxNiches, sourceGroups, sourceLabels, useIdeas } from "./use-ideas";
import { trendIntervals, type TrendInterval, type TrendItem, type TrendSource, type TrendWatch } from "@/types";

const suggestions = ["AI", "Tech", "Machine learning", "Startups", "Science"];
const ease = [0.16, 1, 0.3, 1] as const;

/** The 40px field shell: white, hairline, 8px radius, blue focus ring on whatever input sits inside. */
const fieldShell = "flex h-10 min-w-0 items-center rounded-md border border-input bg-card shadow-xs transition-[border-color,box-shadow] hover:border-[#c9bfad] focus-within:border-cobalt focus-within:shadow-[var(--shadow-xs),var(--shadow-focus)]";
const chip = "inline-flex items-center gap-1.5 rounded-sm px-1.5 py-0.5 text-[0.75rem] font-medium";

function StoryRow({ item, making, onMake, showNiche }: { item: TrendItem; making?: string; onMake: (item: TrendItem) => void; showNiche: boolean }) {
  const reduce = useReducedMotion();
  const big = (item.importance ?? 0) >= 4;
  const source = item.author ?? item.source;
  return (
    <motion.li
      layout={reduce ? false : "position"}
      initial={reduce ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease }}
      className="group flex items-start gap-3.5 px-4 py-3.5 transition-colors hover:bg-[#faf8f4] sm:px-5"
    >
      {/* The outlet's initial, set in the inscriptional face: a quiet way to scan sources. */}
      <span aria-hidden="true" className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-md border border-border bg-[#f7f4ee] font-display text-base text-muted-foreground">
        {(source ?? "?").trim().charAt(0).toUpperCase()}
      </span>
      <div className="min-w-0 flex-1">
        <a href={item.url} target="_blank" rel="noreferrer" className="line-clamp-2 text-[0.9375rem] font-medium leading-snug text-foreground decoration-foreground/30 underline-offset-[0.2em] hover:underline">{item.title}</a>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.8125rem] text-muted-foreground">
          {big && <span className={cn(chip, "bg-lamp/15 text-ochre")}>Big story</span>}
          {item.sourceType && item.sourceType !== "news" && <span className={cn(chip, "bg-muted text-foreground")}>{sourceLabels[item.sourceType].replace(" Shorts", "")}</span>}
          {showNiche && <span className={cn(chip, "border border-border text-muted-foreground")}>{item.niche}</span>}
          <span>{source}{item.publishedAt ? `, ${ago(item.publishedAt)}` : ""}{item.sameStory ? ` (+${item.sameStory} outlets)` : ""}</span>
        </p>
      </div>
      <Button
        type="button"
        variant="outline"
        onClick={() => onMake(item)}
        disabled={Boolean(making)}
        className="min-h-8 shrink-0 px-3 text-[0.8125rem]"
      >
        {making === item.id && <Loader2 size={13} className="animate-spin" aria-hidden="true" />}
        Make a video
      </Button>
    </motion.li>
  );
}

function AddNiche({ adding, onAdd, compact, withInterval }: { adding: boolean; onAdd: (niche: string, interval?: TrendInterval) => void; compact?: boolean; withInterval?: boolean }) {
  const [interval, setIntervalValue] = useState<TrendInterval>("1h");
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const niche = String(new FormData(form).get("niche") ?? "").trim();
    if (niche.length < 2) return;
    onAdd(niche, interval);
    form.reset();
  };
  return (
    <form onSubmit={submit} className={cn("flex items-center gap-2", compact ? "min-w-[min(100%,16rem)] flex-1" : "w-full")}>
      <div className={cn(fieldShell, "flex-1 pl-3")}>
        <Plus size={15} className="shrink-0 text-muted-foreground" aria-hidden="true" />
        <input name="niche" maxLength={200} aria-label="Add a niche" placeholder="Add a niche, e.g. AI and machine learning"
          className="h-full min-w-0 flex-1 bg-transparent px-2 text-sm placeholder:text-[#a39a8b] focus-visible:outline-none!" />
        {withInterval && (
          <select value={interval} onChange={(event) => setIntervalValue(event.target.value as TrendInterval)} aria-label="How often to check"
            className="hidden h-full cursor-pointer rounded-r-md border-l border-border bg-transparent pl-3 pr-2 text-[0.8125rem] text-muted-foreground hover:text-foreground focus-visible:outline-none! sm:block">
            {trendIntervals.map((value) => <option key={value} value={value}>{intervalLabels[value]}</option>)}
          </select>
        )}
      </div>
      <Button type="submit" disabled={adding} className="min-h-10 shrink-0">
        {adding && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}Follow
      </Button>
    </form>
  );
}

function Suggestions({ onAdd, taken }: { onAdd: (niche: string) => void; taken: string[] }) {
  const open = suggestions.filter((niche) => !taken.some((existing) => existing.toLowerCase() === niche.toLowerCase()));
  return (
    <ul className="flex flex-wrap items-center gap-1.5" aria-label="Suggested niches">
      {open.map((niche) => (
        <li key={niche}>
          <button type="button" onClick={() => onAdd(niche)}
            className="inline-flex h-7 items-center gap-1 rounded-sm border border-border bg-card px-2 text-[0.8125rem] text-foreground transition-colors hover:border-[#cfc6b5] hover:bg-secondary">
            <Plus size={12} className="text-muted-foreground" aria-hidden="true" />
            {niche}
          </button>
        </li>
      ))}
    </ul>
  );
}

function StoriesSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div aria-hidden="true" className="divide-y divide-border">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex items-start gap-3.5 px-4 py-3.5 sm:px-5">
          <Skeleton className="size-9 shrink-0" />
          <div className="flex-1 space-y-2 pt-0.5"><Skeleton className="h-4 w-4/5" /><Skeleton className="h-3.5 w-2/5" /></div>
          <Skeleton className="h-8 w-28 shrink-0" />
        </div>
      ))}
    </div>
  );
}

/** Home: the newest stories across the niches you follow, and a quick way to follow one. */
export function IdeasPanel() {
  const { watches, items, adding, making, error, addNiche, makeVideo } = useIdeas(5);
  const niches = watches ?? [];
  const full = niches.length >= maxNiches;

  return (
    <section aria-labelledby="ideas-title" className="surface flex flex-col overflow-hidden">
      <div className="p-6 pb-5">
        <SectionHeader
          id="ideas-title"
          title="Ideas"
          description="New stories in the niches you follow. Be first to make the video."
          actions={niches.length > 0 && (
            <Link href="/ideas" className={buttonVariants({ variant: "outline" })}>All ideas and niches</Link>
          )}
        />

        <div className="mt-5 flex flex-wrap items-center gap-2">
          {niches.map((watch) => (
            <span key={watch.id} className="inline-flex h-7 items-center gap-1.5 rounded-sm border border-border bg-muted px-2 text-[0.8125rem] font-medium">
              <span className={cn("size-1.5 rounded-full", watch.status === "active" ? "bg-aurora" : "bg-muted-foreground")} />
              {watch.niche}
            </span>
          ))}
          {!full && <AddNiche adding={adding} onAdd={(niche) => void addNiche(niche)} compact />}
        </div>
        {watches && niches.length === 0 && <div className="mt-3"><Suggestions onAdd={(niche) => void addNiche(niche)} taken={[]} /></div>}

        {error && <p role="alert" className="mt-4 flex items-center gap-2 text-sm text-destructive"><AlertCircle size={15} aria-hidden="true" />{error}</p>}
      </div>

      {items && items.length > 0 && (
        <ol className="flex flex-col divide-y divide-border border-t border-border">
          <AnimatePresence initial={false}>
            {items.slice(0, 5).map((item) => (
              <StoryRow key={item.id} item={item} making={making} onMake={(story) => void makeVideo(story)} showNiche={niches.length > 1} />
            ))}
          </AnimatePresence>
        </ol>
      )}
      {watches && niches.length === 0 && <p className="border-t border-border px-6 py-5 text-sm text-muted-foreground">Follow a niche and its newest stories show up here.</p>}
      {watches && niches.length > 0 && items?.length === 0 && <p className="border-t border-border px-6 py-5 text-sm text-muted-foreground">No new stories yet. They appear here as your niches are checked.</p>}
      {!watches && (
        <div className="border-t border-border">
          <p className="sr-only" role="status">Loading ideas…</p>
          <StoriesSkeleton rows={2} />
        </div>
      )}

      <p className="mt-auto border-t border-border bg-[#faf8f4] px-6 py-2.5 text-[0.75rem] text-muted-foreground">Fresh stories by Keenable</p>
    </section>
  );
}

/** Ideas page: manage the niches you follow and browse every story. */
export function IdeasPage() {
  const { watches, items, adding, making, error, sources, toggleSource, addNiche, setStatus, removeNiche, makeVideo } = useIdeas(60);
  const [filter, setFilter] = useState<string>();
  const niches = watches ?? [];
  const shown = (items ?? []).filter((item) => !filter || item.watchId === filter);

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Ideas"
        description={`Follow up to ${maxNiches} niches. Atelier checks them for new stories and turns any of them into a video.`}
      />

      {error && <p role="alert" className="mb-6 flex items-center gap-2 text-sm text-destructive"><AlertCircle size={15} aria-hidden="true" />{error}</p>}

      <section aria-labelledby="niches-title" className="surface grid gap-6 p-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-8">
        <div className="min-w-0">
          <SectionHeader
            id="niches-title"
            title="Your niches"
            description="Each niche is checked on its own schedule."
            actions={<span className="text-[0.8125rem] tabular-nums text-muted-foreground">{niches.length} of {maxNiches}</span>}
          />
          <ul className={cn(niches.length > 0 && "mt-4 divide-y divide-border rounded-md border border-border")}>
            <AnimatePresence initial={false}>
              {niches.map((watch) => <NicheRow key={watch.id} watch={watch} onStatus={setStatus} onRemove={removeNiche} />)}
            </AnimatePresence>
          </ul>
          {niches.length < maxNiches ? (
            <div className="mt-4 flex flex-col gap-3">
              <AddNiche adding={adding} onAdd={(niche, interval) => void addNiche(niche, interval)} withInterval />
              {niches.length === 0 && <Suggestions onAdd={(niche) => void addNiche(niche)} taken={niches.map((watch) => watch.niche)} />}
            </div>
          ) : (
            <p className="mt-4 text-sm text-muted-foreground">You follow {maxNiches} niches, the most for now. Remove one to add another.</p>
          )}
        </div>
        <SourcePicker sources={sources} onToggle={(source) => void toggleSource(source)} />
      </section>

      <section aria-labelledby="stories-title" className="surface mt-6 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
          <div>
            <h2 id="stories-title" className="text-[1.0625rem] font-semibold leading-snug tracking-tight">Stories</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">New stories from the niches you follow.</p>
          </div>
          {niches.length > 1 && (
            <div className="inline-flex flex-wrap gap-0.5 rounded-md border border-border bg-muted p-0.5" role="group" aria-label="Filter by niche">
              {[{ id: undefined, niche: "All" }, ...niches].map((entry) => (
                <button key={entry.id ?? "all"} type="button" onClick={() => setFilter(entry.id)} aria-pressed={filter === entry.id}
                  className={cn("h-7 rounded-[6px] px-3 text-[0.8125rem] font-medium transition-colors",
                    filter === entry.id ? "bg-card text-foreground shadow-xs ring-1 ring-border" : "text-muted-foreground hover:text-foreground")}>
                  {entry.niche}
                </button>
              ))}
            </div>
          )}
        </div>
        <ol className="divide-y divide-border">
          <AnimatePresence initial={false}>
            {shown.map((item) => <StoryRow key={item.id} item={item} making={making} onMake={(story) => void makeVideo(story)} showNiche={!filter && niches.length > 1} />)}
          </AnimatePresence>
        </ol>
        {!watches && <StoriesSkeleton />}
        {watches && shown.length === 0 && <p className="px-6 py-10 text-center text-sm text-muted-foreground">{niches.length ? "No stories yet. New ones appear as your niches are checked." : "Follow a niche to start collecting stories."}</p>}
      </section>
    </div>
  );
}

function NicheRow({ watch, onStatus, onRemove }: { watch: TrendWatch; onStatus: (watch: TrendWatch, status: "active" | "paused") => void; onRemove: (watch: TrendWatch) => void }) {
  const reduce = useReducedMotion();
  const status = watch.status === "disabled" ? `Stopped${watch.disabledReason ? `: ${watch.disabledReason}` : ""}` : watch.status === "paused" ? "Paused" : intervalLabels[watch.interval];
  const pauseLabel = watch.status === "active" ? `Pause ${watch.niche}` : `Resume ${watch.niche}`;
  const iconButton = "grid size-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground";
  return (
    <motion.li
      initial={reduce ? false : { opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={reduce ? undefined : { opacity: 0, height: 0 }}
      transition={{ duration: 0.2, ease }}
      className="overflow-hidden"
    >
      <div className="flex items-center gap-3 px-3 py-2.5">
        <span className={cn("size-2 shrink-0 rounded-full", watch.status === "active" ? "bg-aurora" : "bg-muted-foreground/60")} aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{watch.niche}</p>
          <p className="truncate text-[0.8125rem] text-muted-foreground">{status}{watch.provider === "mock" ? " (demo data)" : ""}</p>
        </div>
        <Tooltip>
          <TooltipTrigger asChild>
            <button type="button" onClick={() => onStatus(watch, watch.status === "active" ? "paused" : "active")}
              aria-label={pauseLabel} className={iconButton}>
              {watch.status === "active" ? <Pause size={15} /> : <Play size={15} />}
            </button>
          </TooltipTrigger>
          <TooltipContent>{watch.status === "active" ? "Pause" : "Resume"}</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <button type="button" onClick={() => { if (window.confirm(`Stop following ${watch.niche}?`)) onRemove(watch); }}
              aria-label={`Stop following ${watch.niche}`}
              className={cn(iconButton, "hover:text-destructive")}>
              <X size={15} />
            </button>
          </TooltipTrigger>
          <TooltipContent>Stop following</TooltipContent>
        </Tooltip>
      </div>
    </motion.li>
  );
}

function SourcePicker({ sources, onToggle }: { sources?: TrendSource[]; onToggle: (source: TrendSource) => void }) {
  return (
    <div className="min-w-0 border-t border-border pt-6 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
      <p className="text-[1.0625rem] font-semibold leading-snug tracking-tight">Sources</p>
      <p className="mt-1 text-sm text-muted-foreground">Where new stories come from. Applies to niches you follow from now on.</p>
      <div className="mt-4 flex flex-col gap-4">
        {sourceGroups.map((group) => (
          <div key={group.label} role="group" aria-label={group.label}>
            <p className="text-[0.8125rem] font-medium text-foreground">{group.label}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {group.sources.map((source) => {
                const on = sources?.includes(source) ?? false;
                return (
                  <button key={source} type="button" onClick={() => onToggle(source)} aria-pressed={on} disabled={!sources}
                    className={cn("inline-flex h-8 items-center gap-2 rounded-md border pl-2 pr-3 text-[0.8125rem] font-medium transition-colors disabled:opacity-50",
                      on ? "border-cobalt/45 bg-cobalt/[0.06] text-foreground" : "border-border bg-card text-muted-foreground hover:border-[#cfc6b5] hover:text-foreground")}>
                    <span aria-hidden="true" className={cn("grid size-4 place-items-center rounded-[4px] border transition-colors",
                      on ? "border-cobalt bg-cobalt text-white" : "border-input bg-card text-transparent")}>
                      <Check size={11} strokeWidth={3} />
                    </span>
                    {sourceLabels[source]}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
