"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, json, message } from "@/components/api";
import { savePrefill } from "@/components/studio/prefill";
import type { Project, ResearchContext, TrendInterval, TrendItem, TrendWatch } from "@/types";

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
  }, [refresh]);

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

  return { watches, items, adding, making, error, addNiche, setStatus, removeNiche, makeVideo, refresh };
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
