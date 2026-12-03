"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Film, Loader2, X } from "lucide-react";
import { api, json, message } from "@/components/api";
import { PageHeader } from "@/components/home/page-header";
import { buttonVariants, Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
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
  const reduce = useReducedMotion();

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
      <PageHeader
        title="Content library"
        description={<>Every clip and B-roll you&rsquo;ve uploaded, from all your projects. Select clips to start a new project with them.</>}
      />

      {items && items.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <RoleFilterTabs items={items} value={filter} onChange={setFilter} />
          <p className="text-[0.8125rem] text-muted-foreground">Hover a clip to preview it.</p>
        </div>
      )}

      {error && <p role="alert" className="error mt-4">{error}</p>}

      <div className="mt-5">
        {!items && (
          <div>
            <p className="sr-only" role="status">Loading your clips…</p>
            <div aria-hidden="true" className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-[repeat(auto-fill,minmax(11.5rem,1fr))]">
              {[0, 1, 2, 3, 4].map((index) => (
                <div key={index}><Skeleton className="aspect-[4/5] rounded-lg" /><Skeleton className="mt-2 h-4 w-3/4" /></div>
              ))}
            </div>
          </div>
        )}
        {items && !items.length && !error && (
          <div className="surface flex flex-col items-center px-6 py-14 text-center">
            <span className="grid size-11 place-items-center rounded-md border border-border bg-[#f7f4ee] text-muted-foreground" aria-hidden="true">
              <Film size={20} />
            </span>
            <p className="mt-4 text-[1.0625rem] font-semibold tracking-tight">No clips yet</p>
            <p className="mt-1 text-sm text-muted-foreground">Clips and B-roll you upload to any project show up here.</p>
            <Link href="/projects" className={buttonVariants({ className: "mt-5" })}>Open a project</Link>
          </div>
        )}
        {items && items.length > 0 && !shown.length && (
          <p className="surface px-6 py-10 text-center text-sm text-muted-foreground">Nothing marked as {filter === "broll" ? "B-roll" : "a clip"} yet.</p>
        )}
        <ClipGrid
          items={shown}
          selected={selected}
          onToggle={toggle}
          footer={(item) => (
            <button
              type="button"
              onClick={() => void changeRole(item, roleOf(item) === "broll" ? "clip" : "broll")}
              className="mt-1 self-start rounded-sm text-[0.8125rem] text-cobalt underline-offset-2 hover:underline"
            >
              {roleOf(item) === "broll" ? "Mark as clip" : "Mark as B-roll"}
            </button>
          )}
        />
      </div>

      <AnimatePresence>
        {selected.size > 0 && (
          <motion.form
            key="start-project"
            onSubmit={startProject}
            initial={reduce ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? undefined : { opacity: 0, y: 16 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="fixed inset-x-3 bottom-4 z-50 mx-auto flex max-w-2xl flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-2 pl-3.5 shadow-raised sm:flex-nowrap"
          >
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-sm bg-cobalt/[0.08] px-2 py-1 text-[0.8125rem] font-medium tabular-nums text-cobalt">{selected.size} selected</span>
            <button type="button" onClick={() => setSelected(new Set())} aria-label="Clear selection" className="grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground">
              <X size={15} />
            </button>
            <input
              name="title"
              required
              maxLength={120}
              aria-label="New project name"
              placeholder="Name the new project"
              className="h-10 min-w-0 flex-1 rounded-md border border-input bg-card px-3 text-sm shadow-xs transition-[border-color,box-shadow] placeholder:text-[#a39a8b] hover:border-[#c9bfad] focus-visible:border-cobalt focus-visible:shadow-[var(--shadow-xs),var(--shadow-focus)] focus-visible:outline-none!"
            />
            <Button type="submit" disabled={creating} className="min-h-10 shrink-0">
              {creating && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}Start project
            </Button>
          </motion.form>
        )}
      </AnimatePresence>
    </div>
  );
}
