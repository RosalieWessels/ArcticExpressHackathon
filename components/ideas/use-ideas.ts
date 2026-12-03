"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, json, message } from "@/components/api";
import { savePrefill } from "@/components/studio/prefill";
import { trendSources, type Project, type ResearchContext, type TrendInterval, type TrendItem, type TrendSettings, type TrendSource, type TrendWatch } from "@/types";

export const maxNiches = 3;

/**
 * One model for ideas: a niche you add is watched by a Keenable monitor, and the feed is the newest stories
 * across your niches. A new watch is filled with fresh stories straight away, so there is no separate search.
 */
export function useIdeas(limit = 30) {
  const router = useRouter();
  const [watches, setWatches] = useState<TrendWatch[]>();
  const [items, setItems] = useState<TrendItem[]>();
  const [adding, setAdding] = useState(false);
  const [making, setMaking] = useState<string>();
  const [error, setError] = useState("");
  const [sources, setSources] = useState<TrendSource[]>();

  const refresh = useCallback(async () => {
    const [nextWatches, nextItems] = await Promise.all([
      api<TrendWatch[]>("/api/trends/watches"),
      api<TrendItem[]>(`/api/trends/items?limit=${limit}`),
    ]);
    setWatches(nextWatches);
    setItems(nextItems);
  }, [limit]);

  useEffect(() => {
    refresh().catch((failure) => setError(message(failure)));
    api<TrendSettings>("/api/trends/settings").then((settings) => setSources(settings.sources)).catch(() => setSources([...trendSources]));
  }, [refresh]);

  /** Where stories come from (Sangeeths' sources setting). New watches and searches use it; at least one. */
  const toggleSource = (source: TrendSource) => run(async () => {
    const current = sources ?? [];
    const next = current.includes(source) ? current.filter((value) => value !== source) : trendSources.filter((value) => value === source || current.includes(value));
    if (!next.length) throw new Error("Choose at least one source.");
    const previous = current;
    setSources(next);
    try {
      const saved = await api<TrendSettings>("/api/trends/settings", { ...json({ sources: next }), method: "PUT" });
      setSources(saved.sources?.length ? saved.sources : next);
    } catch (failure) {
      setSources(previous);
      throw failure;
    }
  });

  async function run(work: () => Promise<void>) {
    setError("");
    try {
      await work();
    } catch (failure) {
      setError(message(failure));
    }
  }

  const addNiche = (niche: string, interval: TrendInterval = "1h") => run(async () => {
    setAdding(true);
    try {
      await api<TrendWatch>("/api/trends/watches", json({ niche: niche.trim(), interval }));
      await refresh();
    } finally {
      setAdding(false);
    }
  });

  const setStatus = (watch: TrendWatch, status: "active" | "paused") => run(async () => {
    await api(`/api/trends/watches/${encodeURIComponent(watch.id)}`, { ...json({ status }), method: "PATCH" });
    await refresh();
  });

  const removeNiche = (watch: TrendWatch) => run(async () => {
    await api(`/api/trends/watches/${encodeURIComponent(watch.id)}`, { method: "DELETE" });
    await refresh();
  });

  /** Creates a project from a story and opens the studio with the starter prompt and sources filled in. */
  const makeVideo = (item: TrendItem) => run(async () => {
    setMaking(item.id);
    try {
      const created = await api<{ project: Project; researchContext: ResearchContext; starterPrompt: string }>(
        `/api/trends/items/${encodeURIComponent(item.id)}/project`, { method: "POST" });
      savePrefill(created.project.id, { prompt: created.starterPrompt, researchContext: created.researchContext });
      router.push(`/projects/${created.project.id}`);
    } catch (failure) {
      setMaking(undefined);
      throw failure;
    }
  });

  return { watches, items, adding, making, error, sources, toggleSource, addNiche, setStatus, removeNiche, makeVideo, refresh };
}

export function ago(iso?: string) {
  if (!iso) return "";
  const minutes = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return hours < 24 ? `${hours} h ago` : `${Math.round(hours / 24)} d ago`;
}

export const intervalLabels: Record<TrendInterval, string> = {
  "30m": "Every 30 minutes",
  "1h": "Every hour",
  "6h": "Every 6 hours",
  "1d": "Once a day",
};

export const sourceLabels: Record<TrendSource, string> = {
  news: "Web news",
  research: "Research",
  instagram: "Instagram",
  tiktok: "TikTok",
  x: "X",
  youtube: "YouTube Shorts",
};
export const sourceGroups: { label: string; sources: TrendSource[] }[] = [
  { label: "Web", sources: ["news", "research"] },
  { label: "Social", sources: ["instagram", "tiktok", "x", "youtube"] },
];
