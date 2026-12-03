"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, X } from "lucide-react";
import { api, json, message } from "@/components/api";
import { ClipGrid, maxClipsPerImport, RoleFilterTabs, roleOf, type RoleFilter } from "./clip-grid";
import type { ContentLibraryItem, FootageRole, Project, VideoAsset } from "@/types";

/**
 * Every clip and B-roll the creator has uploaded, across projects. Select clips to start a new project with them;
 * nothing is uploaded again.
 */
export function ContentLibrary() {
  const router = useRouter();
  const [items, setItems] = useState<ContentLibraryItem[]>();
  const [filter, setFilter] = useState<RoleFilter>("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    api<ContentLibraryItem[]>("/api/content").then(setItems).catch((failure) => { setItems([]); setError(message(failure)); });
  }, []);

  const shown = items?.filter((item) => filter === "all" || roleOf(item) === filter) ?? [];

  function toggle(assetId: string) {
    setError("");
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(assetId)) next.delete(assetId);
      else if (next.size >= maxClipsPerImport) setError(`A project can start with up to ${maxClipsPerImport} clips.`);
      else next.add(assetId);
      return next;
    });
  }

  async function changeRole(item: ContentLibraryItem, role: FootageRole) {
    setError("");
    const before = items;
    setItems((current) => current?.map((entry) => (entry.asset.id === item.asset.id ? { ...entry, asset: { ...entry.asset, role } } : entry)));
    try {
      await api<VideoAsset>(`/api/content/${encodeURIComponent(item.asset.id)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role }),
      });
    } catch (failure) {
      setItems(before);
      setError(message(failure));
    }
  }

  async function startProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = String(new FormData(event.currentTarget).get("title") ?? "").trim();
    if (!title || !selected.size) return;
    setCreating(true);
    setError("");
    try {
      const project = await api<Project>("/api/projects", json({ title, assetIds: [...selected] }));
      router.push(`/projects/${project.id}`);
    } catch (failure) {
      setError(message(failure));
      setCreating(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl pb-28">
      <h1 className="font-display text-[clamp(2rem,4vw,3rem)] leading-[1.05]">Content library</h1>
      <p className="mt-3 max-w-[52ch] text-lg text-muted-foreground">
        Every clip and B-roll you&rsquo;ve uploaded, from all your projects. Select clips to start a new project with them.
      </p>

      {items && items.length > 0 && (
        <div className="mt-8"><RoleFilterTabs items={items} value={filter} onChange={setFilter} /></div>
      )}

      {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}

      <div className="mt-5">
        {!items && <p className="text-sm text-muted-foreground">Loading your clips…</p>}
        {items && !items.length && !error && (
          <div className="rounded-2xl border border-dashed border-foreground/25 px-6 py-12 text-center">
            <p className="font-semibold">No clips yet</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Clips and B-roll you upload to any project show up here. <Link href="/projects" className="underline underline-offset-2 hover:text-foreground">Open a project</Link>
            </p>
          </div>
        )}
        {items && items.length > 0 && !shown.length && (
          <p className="text-sm text-muted-foreground">Nothing marked as {filter === "broll" ? "B-roll" : "a clip"} yet.</p>
        )}
        <ClipGrid
          items={shown}
          selected={selected}
          onToggle={toggle}
          footer={(item) => (
            <button
              type="button"
              onClick={() => void changeRole(item, roleOf(item) === "broll" ? "clip" : "broll")}
              className="mt-0.5 self-start text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            >
              {roleOf(item) === "broll" ? "Mark as clip" : "Mark as B-roll"}
            </button>
          )}
        />
      </div>

      {selected.size > 0 && (
        <form
          onSubmit={startProject}
          className="fixed inset-x-3 bottom-4 z-50 mx-auto flex max-w-2xl flex-wrap items-center gap-2 rounded-2xl border border-border bg-card p-2.5 pl-4 shadow-[0_24px_60px_-30px_rgb(29_25_21/0.5)] sm:flex-nowrap"
        >
          <span className="shrink-0 text-sm font-semibold tabular-nums">{selected.size} selected</span>
          <button type="button" onClick={() => setSelected(new Set())} aria-label="Clear selection" className="grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground">
            <X size={15} />
          </button>
          <input
            name="title"
            required
            maxLength={120}
            aria-label="New project name"
            placeholder="Name the new project"
            className="min-w-0 flex-1 rounded-full border border-input bg-background px-3.5 py-1.5 text-sm placeholder:text-muted-foreground focus:border-foreground/50 focus:outline-none"
          />
          <button type="submit" disabled={creating} className="flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-4 py-1.5 text-sm font-semibold text-primary-foreground disabled:opacity-50">
            {creating && <Loader2 size={13} className="animate-spin" aria-hidden="true" />}Start project
          </button>
        </form>
      )}
    </div>
  );
}
