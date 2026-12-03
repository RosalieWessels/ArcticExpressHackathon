"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Clapperboard, ExternalLink, Pause, Play, Radar, RefreshCw, Search, Trash2 } from "lucide-react";
import { api, json, message } from "@/components/api";
import { Button } from "@/components/ui/button";
import {
  trendIntervals, trendSources, type TrendInterval, type TrendItem, type TrendSettings, type TrendSource, type TrendWatch,
} from "@/types";

const exampleNiches = ["Tech", "AI", "Machine learning", "Startups", "Science"];

const intervalLabels: Record<TrendInterval, string> = {
  "30m": "Every 30 min",
  "1h": "Hourly",
  "6h": "Every 6 hours",
  "1d": "Daily",
};

/** Names for the Sources setting and the watches list. */
const sourceLabels: Record<TrendSource, string> = {
  news: "Web news",
  research: "Research",
  instagram: "Instagram",
  tiktok: "TikTok",
  x: "X",
  youtube: "YouTube Shorts",
};

/** Short platform badges on a headline. */
const sourceBadges: Record<TrendSource, string> = {
  news: "News",
  research: "Research",
  instagram: "Instagram",
  tiktok: "TikTok",
  x: "X",
  youtube: "YouTube",
};

const sourceHints: Partial<Record<TrendSource, string>> = {
  research: "papers and model releases",
};

const sourceGroups: { label: string; sources: TrendSource[] }[] = [
  { label: "Web", sources: ["news", "research"] },
  { label: "Social", sources: ["instagram", "tiktok", "x", "youtube"] },
];

const socialSources = new Set<TrendSource>(["instagram", "tiktok", "x", "youtube"]);

/** How often watched items are refreshed while the page is visible. */
const refreshMs = 60_000;

function minutesBetween(from: number, to: number) {
  return Math.round((to - from) / 60_000);
}

/** "just now", "12 min ago", "3 h ago", "2 d ago". */
function timeAgo(iso: string, now: number) {
  const minutes = minutesBetween(new Date(iso).getTime(), now);
  if (Number.isNaN(minutes)) return "";
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}

/** "in 12 min", "in 3 h", "soon". */
function timeUntil(iso: string, now: number) {
  const minutes = minutesBetween(now, new Date(iso).getTime());
  if (Number.isNaN(minutes)) return "";
  if (minutes < 1) return "soon";
  if (minutes < 60) return `in ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `in ${hours} h`;
  return `in ${Math.round(hours / 24)} d`;
}

function truncate(text: string, length = 160) {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > length ? `${clean.slice(0, length - 1).trimEnd()}…` : clean;
}

function importanceLabel(importance?: number) {
  if (importance === undefined) return null;
  if (importance >= 4) return "High";
  if (importance === 3) return "Medium";
  return null;
}

function Headline({ item, now, pending, onMakeVideo }: {
  item: TrendItem;
  now: number;
  pending: boolean;
  onMakeVideo: (item: TrendItem) => void;
}) {
  const blurb = item.summary || (item.excerpt ? truncate(item.excerpt) : "");
  const importance = importanceLabel(item.importance);
  const when = timeAgo(item.publishedAt ?? item.foundAt, now);
  const host = item.source.replace(/^www\./, "");
  // A social post's host (instagram.com, x.com) repeats the platform badge, so the author replaces it.
  const showHost = !item.author || !item.sourceType || !socialSources.has(item.sourceType);
  return (
    <li className="trend-headline">
      <div className="trend-headline-body">
        <a href={item.url} target="_blank" rel="noopener noreferrer" className="trend-title">
          {item.title}<ExternalLink size={13} aria-hidden="true" className="inline-icon" />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
        {blurb && <p className="trend-summary">{blurb}</p>}
        <div className="trend-meta">
          {item.sourceType && <span className={`trend-badge trend-platform trend-platform-${item.sourceType}`}>
            <span className="sr-only">Source: </span>{sourceBadges[item.sourceType]}
          </span>}
          {showHost && <span>{host}</span>}
          {item.author && <span className="trend-author">by {item.author}</span>}
          {when && <span>{item.publishedAt ? when : `found ${when}`}</span>}
          {importance && <span className={`trend-badge trend-importance-${importance.toLowerCase()}`}>
            <span className="sr-only">Importance: </span>{importance}
          </span>}
          {(item.sameStory ?? 0) > 0 && <span>+{item.sameStory} outlet{item.sameStory === 1 ? "" : "s"}</span>}
          {item.fromSearch && <span className="trend-badge" title="Found when you started this watch. New stories get an importance score.">Recent</span>}
          {item.provider === "mock" && <span className="trend-badge" title="Sample data: no Keenable key is set">Demo</span>}
        </div>
      </div>
      <Button type="button" variant="outline" disabled={pending} aria-busy={pending} onClick={() => onMakeVideo(item)}>
        <Clapperboard size={16} aria-hidden="true" />
        {pending ? "Creating project…" : "Make a video"}
        <span className="sr-only"> about {item.title}</span>
      </Button>
    </li>
  );
}

/**
 * Trend radar: instant search over the creator's chosen sources plus standing Keenable watches per niche.
 * Functional first version; Christian owns the final design.
 */
export function TrendRadar() {
  const router = useRouter();
  const [niche, setNiche] = useState("");
  const [watchInterval, setWatchInterval] = useState<TrendInterval>("1h");
  const [now, setNow] = useState(() => Date.now());

  const [results, setResults] = useState<{ niche: string; items: TrendItem[] }>();
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");

  const [watches, setWatches] = useState<TrendWatch[]>();
  const [watchPending, setWatchPending] = useState(false);
  const [watchError, setWatchError] = useState("");
  const [watchNotice, setWatchNotice] = useState("");
  const [busyWatchId, setBusyWatchId] = useState("");

  const [watched, setWatched] = useState<TrendItem[]>();
  const [refreshing, setRefreshing] = useState(false);
  const [feedError, setFeedError] = useState("");

  const [makingId, setMakingId] = useState("");
  const [makeError, setMakeError] = useState("");

  const [sources, setSources] = useState<TrendSource[]>();
  const [sourcesError, setSourcesError] = useState("");
  /** Last sources the server confirmed, to revert to when a save fails. */
  const savedSources = useRef<TrendSource[]>([]);
  /** Counts saves so only the latest one updates or reverts the checkboxes. */
  const saveCount = useRef(0);

  useEffect(() => {
    let cancelled = false;
    api<TrendSettings>("/api/trends/settings")
      .then((settings) => {
        if (cancelled) return;
        savedSources.current = settings.sources;
        setSources(settings.sources);
      })
      .catch((failure) => {
        if (cancelled) return;
        setSourcesError(`Could not load your sources: ${message(failure)}`);
        setSources((current) => current ?? []);
      });
    return () => { cancelled = true; };
  }, []);

  async function toggleSource(source: TrendSource, checked: boolean) {
    const current = sources ?? [];
    const next = checked
      ? trendSources.filter((value) => value === source || current.includes(value))
      : current.filter((value) => value !== source);
    if (next.length === 0) {
      setSourcesError("Choose at least one source.");
      return;
    }
    const attempt = ++saveCount.current;
    setSources(next);
    setSourcesError("");
    try {
      const saved = await api<TrendSettings | undefined>("/api/trends/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sources: next }),
      });
      const confirmed = saved?.sources?.length ? saved.sources : next;
      savedSources.current = confirmed;
      if (attempt === saveCount.current) setSources(confirmed);
    } catch (failure) {
      if (attempt !== saveCount.current) return;
      setSources(savedSources.current);
      setSourcesError(`Could not save your sources: ${message(failure)}`);
    }
  }

  const loadWatched = useCallback(async () => {
    setRefreshing(true);
    try {
      setWatched(await api<TrendItem[]>("/api/trends/items"));
      setFeedError("");
    } catch (failure) {
      setFeedError(message(failure));
    } finally {
      setRefreshing(false);
      setNow(Date.now());
    }
  }, []);

  const loadWatches = useCallback(async () => {
    try {
      setWatches(await api<TrendWatch[]>("/api/trends/watches"));
    } catch (failure) {
      setWatchError(message(failure));
      setWatches((current) => current ?? []);
    }
  }, []);

  useEffect(() => {
    void loadWatches();
    void loadWatched();
  }, [loadWatches, loadWatched]);

  // Refresh watched items every minute, but only while the tab is visible; catch up when it becomes visible again.
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") void loadWatched();
    };
    const timer = window.setInterval(tick, refreshMs);
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void loadWatched();
        void loadWatches();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [loadWatched, loadWatches]);

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = niche.trim();
    if (!value) return;
    setSearching(true);
    setSearchError("");
    try {
      setResults(await api<{ niche: string; items: TrendItem[] }>(`/api/trends?niche=${encodeURIComponent(value)}`));
      setNow(Date.now());
    } catch (failure) {
      setSearchError(message(failure));
    } finally {
      setSearching(false);
    }
  }

  async function watch() {
    const value = niche.trim();
    setWatchError("");
    setWatchNotice("");
    if (value.length < 2) {
      setWatchError("Enter a niche to watch, for example AI or machine learning.");
      return;
    }
    setWatchPending(true);
    try {
      const created = await api<TrendWatch>("/api/trends/watches", json({ niche: value, interval: watchInterval }));
      setWatches((current) => [created, ...(current ?? []).filter((item) => item.id !== created.id)]);
      setWatchNotice(`Watching "${created.niche}". New stories show up below as they break.`);
      // The server seeds a new watch with current headlines, so show them right away.
      await Promise.all([loadWatched(), loadWatches()]);
    } catch (failure) {
      setWatchError(message(failure));
    } finally {
      setWatchPending(false);
    }
  }

  async function setStatus(target: TrendWatch, status: "active" | "paused") {
    setBusyWatchId(target.id);
    setWatchError("");
    try {
      const updated = await api<TrendWatch>(`/api/trends/watches/${encodeURIComponent(target.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      setWatches((current) => current?.map((item) => (item.id === updated.id ? updated : item)));
    } catch (failure) {
      setWatchError(message(failure));
    } finally {
      setBusyWatchId("");
    }
  }

  async function remove(target: TrendWatch) {
    if (!window.confirm(`Stop watching "${target.niche}"?`)) return;
    setBusyWatchId(target.id);
    setWatchError("");
    try {
      await api<{ deleted: true }>(`/api/trends/watches/${encodeURIComponent(target.id)}`, { method: "DELETE" });
      setWatches((current) => current?.filter((item) => item.id !== target.id));
      setWatched((current) => current?.filter((item) => item.watchId !== target.id));
    } catch (failure) {
      setWatchError(message(failure));
    } finally {
      setBusyWatchId("");
    }
  }

  async function makeVideo(item: TrendItem) {
    setMakingId(item.id);
    setMakeError("");
    try {
      const created = await api<{ project: { id: string } }>(
        `/api/trends/items/${encodeURIComponent(item.id)}/project`, { method: "POST" });
      router.push(`/projects/${created.project.id}`);
    } catch (failure) {
      setMakeError(message(failure));
      setMakingId("");
    }
  }

  const onlyOneSource = sources?.length === 1;

  const headline = (item: TrendItem) => (
    <Headline key={item.id} item={item} now={now} pending={makingId === item.id}
      onMakeVideo={(target) => void makeVideo(target)} />
  );

  return (
    <section className="panel trend-radar" aria-labelledby="trend-radar-title">
      <div>
        <h2 id="trend-radar-title"><Radar size={20} aria-hidden="true" className="trend-heading-icon" /> Trend radar</h2>
        <p className="muted">Catch breaking stories in your niche first. Powered by Keenable.</p>
      </div>

      <form onSubmit={search} className="form-stack">
        <label>Your niche
          <input name="niche" value={niche} onChange={(event) => setNiche(event.target.value)}
            required minLength={2} maxLength={200} placeholder="A topic, or your own words: e.g. open-source AI models from European labs" />
        </label>
        <div className="trend-chips" id="trend-niche-examples" role="group" aria-label="Example niches">
          {exampleNiches.map((example) => (
            <button key={example} type="button" className="trend-chip" aria-pressed={niche === example}
              onClick={() => setNiche(example)}>{example}</button>
          ))}
        </div>
        <fieldset className="trend-sources" aria-describedby={onlyOneSource ? "trend-sources-hint" : undefined}>
          <legend>Sources</legend>
          {sourceGroups.map((group) => (
            <div key={group.label} className="trend-source-group" role="group" aria-label={group.label}>
              <span className="trend-source-group-label" aria-hidden="true">{group.label}</span>
              {group.sources.map((source) => {
                const checked = sources?.includes(source) ?? false;
                const last = checked && onlyOneSource;
                return (
                  <label key={source} className="trend-source" title={last ? "Choose at least one source." : undefined}>
                    <input type="checkbox" checked={checked} disabled={!sources || last}
                      onChange={(event) => void toggleSource(source, event.target.checked)} />
                    <span>{sourceLabels[source]}
                      {sourceHints[source] && <small className="trend-source-hint"> ({sourceHints[source]})</small>}
                    </span>
                  </label>
                );
              })}
            </div>
          ))}
          {!sources && <small className="muted">Loading sources…</small>}
          {onlyOneSource && <small id="trend-sources-hint" className="muted trend-source-note">Choose at least one source.</small>}
        </fieldset>
        {sourcesError && <p role="alert" className="error">{sourcesError}</p>}
        <div className="trend-actions">
          <Button disabled={searching}><Search size={16} aria-hidden="true" />{searching ? "Searching…" : "Find stories"}</Button>
          <label className="trend-interval">
            <span className="sr-only">How often to check</span>
            <select value={watchInterval} onChange={(event) => setWatchInterval(event.target.value as TrendInterval)}>
              {trendIntervals.map((value) => <option key={value} value={value}>{intervalLabels[value]}</option>)}
            </select>
          </label>
          <Button type="button" variant="outline" disabled={watchPending} onClick={() => void watch()}>
            <Radar size={16} aria-hidden="true" />{watchPending ? "Creating watch…" : "Watch this niche"}
          </Button>
        </div>
      </form>
      {watchError && <p role="alert" className="error">{watchError}</p>}
      {watchNotice && <p role="status" className="notice notice-success">{watchNotice}</p>}
      {makeError && <p role="alert" className="error">{makeError}</p>}

      <div aria-live="polite" aria-busy={searching}>
        {searchError && <p role="alert" className="error">{searchError}</p>}
        {searching && <p className="muted">Searching your sources…</p>}
        {!searching && results && (
          <>
            <h3>Fresh in &ldquo;{results.niche}&rdquo;</h3>
            {results.items.length === 0
              ? <p className="muted">No fresh stories found for this niche. Try a broader term.</p>
              : <ul className="item-list trend-list">{results.items.map(headline)}</ul>}
          </>
        )}
      </div>

      <div className="trend-section">
        <h3>Your watches</h3>
        {!watches && <p className="muted">Loading watches…</p>}
        {watches?.length === 0 && <p className="muted">No watches yet. Enter a niche and choose Watch this niche.</p>}
        {watches && watches.length > 0 && (
          <ul className="item-list">
            {watches.map((item) => {
              const busy = busyWatchId === item.id;
              return (
                <li key={item.id} className="trend-watch">
                  <div>
                    <strong>{item.niche}</strong>
                    <small className="trend-meta">
                      <span className={`trend-badge trend-status trend-status-${item.status}`}>{item.status}</span>
                      <span>{intervalLabels[item.interval]}</span>
                      {item.sources && item.sources.length > 0 && (
                        <span className="trend-watch-sources">
                          <span className="sr-only">Sources: </span>{item.sources.map((source) => sourceLabels[source]).join(", ")}
                        </span>
                      )}
                      {item.status === "active" && item.nextRunAt && <span>Next check {timeUntil(item.nextRunAt, now)}</span>}
                      {item.provider === "mock" && <span className="trend-badge">Demo</span>}
                    </small>
                    {item.status === "disabled" && item.disabledReason && <small className="trend-disabled">{item.disabledReason}</small>}
                  </div>
                  <div className="trend-watch-actions">
                    {item.status !== "disabled" && (
                      <Button type="button" variant="outline" disabled={busy}
                        onClick={() => void setStatus(item, item.status === "active" ? "paused" : "active")}>
                        {item.status === "active"
                          ? <><Pause size={16} aria-hidden="true" />Pause</>
                          : <><Play size={16} aria-hidden="true" />Resume</>}
                        <span className="sr-only"> watch for {item.niche}</span>
                      </Button>
                    )}
                    <Button type="button" variant="outline" disabled={busy} onClick={() => void remove(item)}>
                      <Trash2 size={16} aria-hidden="true" />Delete<span className="sr-only"> watch for {item.niche}</span>
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="trend-section">
        <div className="trend-section-head">
          <h3>New in your watched niches</h3>
          <Button type="button" variant="outline" disabled={refreshing} onClick={() => { void loadWatched(); void loadWatches(); }}>
            <RefreshCw size={16} aria-hidden="true" />{refreshing ? "Refreshing…" : "Refresh"}
          </Button>
        </div>
        <p className="muted trend-hint">Updates every minute while this page is open. A new watch&apos;s first results can take a few minutes.</p>
        {feedError && <p role="alert" className="error">{feedError}</p>}
        {!watched && !feedError && <p className="muted">Loading stories…</p>}
        {watched?.length === 0 && <p className="muted">No important stories from your watches yet.</p>}
        {watched && watched.length > 0 && <ul className="item-list trend-list">{watched.map(headline)}</ul>}
      </div>
    </section>
  );
}
