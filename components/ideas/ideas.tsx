"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { AlertCircle, Loader2, Pause, Play, Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { ago, intervalLabels, maxNiches, sourceGroups, sourceLabels, useIdeas } from "./use-ideas";
import { trendIntervals, type TrendInterval, type TrendItem, type TrendSource, type TrendWatch } from "@/types";

const suggestions = ["AI", "Tech", "Machine learning", "Startups", "Science"];

function StoryRow({ item, making, onMake, showNiche }: { item: TrendItem; making?: string; onMake: (item: TrendItem) => void; showNiche: boolean }) {
  const big = (item.importance ?? 0) >= 4;
  return (
    <li className="flex items-start gap-4 border-t border-border py-3.5">
      <div className="min-w-0 flex-1">
        <a href={item.url} target="_blank" rel="noreferrer" className="line-clamp-2 font-semibold leading-snug hover:underline">{item.title}</a>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
          {big && <span className="rounded-full bg-lamp/15 px-2 py-0.5 text-xs font-semibold text-lamp">Big story</span>}
          {item.sourceType && item.sourceType !== "news" && <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-foreground">{sourceLabels[item.sourceType].replace(" Shorts", "")}</span>}
          {showNiche && <span className="rounded-full border border-border px-2 py-0.5 text-xs">{item.niche}</span>}
          <span>{item.author ?? item.source}{item.publishedAt ? `, ${ago(item.publishedAt)}` : ""}{item.sameStory ? ` (+${item.sameStory} outlets)` : ""}</span>
        </p>
      </div>
      <button
        type="button"
        onClick={() => onMake(item)}
        disabled={Boolean(making)}
        className="flex shrink-0 items-center gap-1.5 rounded-full border border-foreground/70 px-3 py-1.5 text-sm font-semibold transition-colors hover:bg-primary hover:text-primary-foreground disabled:opacity-50"
      >
        {making === item.id && <Loader2 size={13} className="animate-spin" aria-hidden="true" />}
        Make a video
      </button>
    </li>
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
    <form onSubmit={submit} className={cn("flex items-center gap-2 rounded-full border border-input bg-background/60 py-1 pl-4 pr-1 focus-within:border-foreground/60", compact ? "min-w-0 flex-1" : "w-full")}>
      <Plus size={15} className="shrink-0 text-muted-foreground" aria-hidden="true" />
      <input name="niche" maxLength={200} aria-label="Add a niche" placeholder="Add a niche, e.g. AI and machine learning"
        className="min-w-0 flex-1 bg-transparent py-1.5 text-[0.95rem] placeholder:text-muted-foreground focus:outline-none" />
      {withInterval && (
        <select value={interval} onChange={(event) => setIntervalValue(event.target.value as TrendInterval)} aria-label="How often to check"
          className="hidden rounded-full bg-transparent px-2 py-1.5 text-sm text-muted-foreground focus:outline-none sm:block">
          {trendIntervals.map((value) => <option key={value} value={value}>{intervalLabels[value]}</option>)}
        </select>
      )}
      <button type="submit" disabled={adding} className="flex items-center gap-1.5 rounded-full bg-primary px-4 py-1.5 text-sm font-semibold text-primary-foreground disabled:opacity-50">
        {adding && <Loader2 size={13} className="animate-spin" aria-hidden="true" />}Follow
      </button>
    </form>
  );
}

function Suggestions({ onAdd, taken }: { onAdd: (niche: string) => void; taken: string[] }) {
  const open = suggestions.filter((niche) => !taken.some((existing) => existing.toLowerCase() === niche.toLowerCase()));
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Suggested niches">
      {open.map((niche) => (
        <li key={niche}>
          <button type="button" onClick={() => onAdd(niche)} className="rounded-full border border-border px-3 py-1 text-sm transition-colors hover:border-foreground/50">
            {niche}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Home: the newest stories across the niches you follow, and a quick way to follow one. */
export function IdeasPanel() {
  const { watches, items, adding, making, error, addNiche, makeVideo } = useIdeas(5);
  const niches = watches ?? [];
  const full = niches.length >= maxNiches;

  return (
    <section aria-labelledby="ideas-title" className="flex flex-col rounded-[22px] border border-border bg-card p-6">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="ideas-title" className="font-semiwide text-xl font-bold tracking-[-0.01em]">Ideas</h2>
        <span className="text-xs text-muted-foreground">Fresh stories by Keenable</span>
      </div>
      <p className="mt-1 text-muted-foreground">New stories in the niches you follow. Be first to make the video.</p>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {niches.map((watch) => (
          <span key={watch.id} className="flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1.5 text-sm font-medium">
            <span className={cn("size-1.5 rounded-full", watch.status === "active" ? "bg-aurora" : "bg-muted-foreground")} />
            {watch.niche}
          </span>
        ))}
        {!full && <AddNiche adding={adding} onAdd={(niche) => void addNiche(niche)} compact />}
      </div>
      {watches && niches.length === 0 && <div className="mt-3"><Suggestions onAdd={(niche) => void addNiche(niche)} taken={[]} /></div>}

      {error && <p role="alert" className="mt-4 flex items-center gap-2 text-sm text-destructive"><AlertCircle size={15} aria-hidden="true" />{error}</p>}

      {items && items.length > 0 && (
        <ol className="mt-5 flex flex-col">
          {items.slice(0, 5).map((item) => (
            <StoryRow key={item.id} item={item} making={making} onMake={(story) => void makeVideo(story)} showNiche={niches.length > 1} />
          ))}
        </ol>
      )}
      {watches && niches.length === 0 && <p className="mt-6 text-sm text-muted-foreground">Follow a niche and its newest stories show up here.</p>}
      {watches && niches.length > 0 && items?.length === 0 && <p className="mt-6 text-sm text-muted-foreground">No new stories yet. They appear here as your niches are checked.</p>}
      {!watches && <p className="mt-6 text-sm text-muted-foreground">Loading ideas…</p>}

      {niches.length > 0 && (
        <Link href="/ideas" className="mt-auto self-start pt-4 text-sm font-semibold underline-offset-4 hover:underline">All ideas and niches</Link>
      )}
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
    <div className="mx-auto max-w-5xl">
      <h1 className="font-wide text-[clamp(2rem,4vw,3rem)] font-[780] leading-[1.05] tracking-[-0.02em]">Ideas</h1>
      <p className="mt-3 max-w-[52ch] text-lg text-muted-foreground">Follow up to {maxNiches} niches. Atelier checks them for new stories and turns any of them into a video.</p>

      {error && <p role="alert" className="mt-6 flex items-center gap-2 text-sm text-destructive"><AlertCircle size={15} aria-hidden="true" />{error}</p>}

      <section aria-labelledby="niches-title" className="mt-8 rounded-[22px] border border-border bg-card p-6">
        <h2 id="niches-title" className="font-semiwide text-lg font-bold">Your niches</h2>
        <ul className="mt-3">
          {niches.map((watch) => <NicheRow key={watch.id} watch={watch} onStatus={setStatus} onRemove={removeNiche} />)}
        </ul>
        {niches.length < maxNiches ? (
          <div className="mt-4 flex flex-col gap-3">
            <AddNiche adding={adding} onAdd={(niche, interval) => void addNiche(niche, interval)} withInterval />
            {niches.length === 0 && <Suggestions onAdd={(niche) => void addNiche(niche)} taken={niches.map((watch) => watch.niche)} />}
          </div>
        ) : (
          <p className="mt-4 text-sm text-muted-foreground">You follow {maxNiches} niches, the most for now. Remove one to add another.</p>
        )}
        <SourcePicker sources={sources} onToggle={(source) => void toggleSource(source)} />
      </section>

      <section aria-labelledby="stories-title" className="mt-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="stories-title" className="font-semiwide text-lg font-bold">Stories</h2>
          {niches.length > 1 && (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by niche">
              {[{ id: undefined, niche: "All" }, ...niches].map((entry) => (
                <button key={entry.id ?? "all"} type="button" onClick={() => setFilter(entry.id)} aria-pressed={filter === entry.id}
                  className={cn("rounded-full border px-3 py-1 text-sm", filter === entry.id ? "border-foreground bg-primary text-primary-foreground" : "border-border hover:border-foreground/50")}>
                  {entry.niche}
                </button>
              ))}
            </div>
          )}
        </div>
        <ol className="mt-3">
          {shown.map((item) => <StoryRow key={item.id} item={item} making={making} onMake={(story) => void makeVideo(story)} showNiche={!filter && niches.length > 1} />)}
        </ol>
        {watches && shown.length === 0 && <p className="border-t border-border py-4 text-sm text-muted-foreground">{niches.length ? "No stories yet. New ones appear as your niches are checked." : "Follow a niche to start collecting stories."}</p>}
      </section>
    </div>
  );
}

function NicheRow({ watch, onStatus, onRemove }: { watch: TrendWatch; onStatus: (watch: TrendWatch, status: "active" | "paused") => void; onRemove: (watch: TrendWatch) => void }) {
  const status = watch.status === "disabled" ? `Stopped${watch.disabledReason ? `: ${watch.disabledReason}` : ""}` : watch.status === "paused" ? "Paused" : intervalLabels[watch.interval];
  return (
    <li className="flex items-center gap-3 border-t border-border py-3 first:border-t-0">
      <span className={cn("size-2 shrink-0 rounded-full", watch.status === "active" ? "bg-aurora" : "bg-muted-foreground")} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{watch.niche}</p>
        <p className="truncate text-sm text-muted-foreground">{status}{watch.provider === "mock" ? " (demo data)" : ""}</p>
      </div>
      <button type="button" onClick={() => onStatus(watch, watch.status === "active" ? "paused" : "active")}
        aria-label={watch.status === "active" ? `Pause ${watch.niche}` : `Resume ${watch.niche}`}
        className="grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground">
        {watch.status === "active" ? <Pause size={15} /> : <Play size={15} />}
      </button>
      <button type="button" onClick={() => { if (window.confirm(`Stop following ${watch.niche}?`)) onRemove(watch); }}
        aria-label={`Stop following ${watch.niche}`}
        className="grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground">
        <X size={15} />
      </button>
    </li>
  );
}

function SourcePicker({ sources, onToggle }: { sources?: TrendSource[]; onToggle: (source: TrendSource) => void }) {
  return (
    <div className="mt-6 border-t border-border pt-5">
      <p className="font-semibold">Sources</p>
      <p className="mt-0.5 text-sm text-muted-foreground">Where new stories come from. Applies to niches you follow from now on.</p>
      <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:gap-8">
        {sourceGroups.map((group) => (
          <div key={group.label} role="group" aria-label={group.label}>
            <p className="text-xs text-muted-foreground">{group.label}</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {group.sources.map((source) => {
                const on = sources?.includes(source) ?? false;
                return (
                  <button key={source} type="button" onClick={() => onToggle(source)} aria-pressed={on} disabled={!sources}
                    className={cn("rounded-full border px-3 py-1 text-sm transition-colors disabled:opacity-50", on ? "border-foreground bg-primary text-primary-foreground" : "border-border hover:border-foreground/50")}>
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
