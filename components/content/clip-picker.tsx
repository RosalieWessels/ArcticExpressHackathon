"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, X } from "lucide-react";
import { api, message } from "@/components/api";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ClipGrid, maxClipsPerImport, RoleFilterTabs, roleOf, type RoleFilter } from "./clip-grid";
import type { ContentLibraryItem } from "@/types";

/**
 * A dialog in the studio for adding clips the creator already uploaded to other projects.
 * Clips already in this project (same stored file) are left out.
 */
export function ClipPicker({ excludeObjectKeys, onAdd, onClose }: {
  excludeObjectKeys: Set<string>;
  onAdd: (assetIds: string[]) => Promise<void>;
  onClose: () => void;
}) {
  const [items, setItems] = useState<ContentLibraryItem[]>();
  const [filter, setFilter] = useState<RoleFilter>("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    api<ContentLibraryItem[]>("/api/content")
      .then((all) => setItems(all.filter((item) => !excludeObjectKeys.has(item.asset.objectKey))))
      .catch((failure) => { setItems([]); setError(message(failure)); });
    // Read once when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);

  const shown = items?.filter((item) => filter === "all" || roleOf(item) === filter) ?? [];

  function toggle(assetId: string) {
    setError("");
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(assetId)) next.delete(assetId);
      else if (next.size >= maxClipsPerImport) setError(`Add up to ${maxClipsPerImport} clips at a time.`);
      else next.add(assetId);
      return next;
    });
  }

  async function add() {
    setAdding(true);
    setError("");
    try {
      await onAdd([...selected]);
      onClose();
    } catch (failure) {
      setError(message(failure));
      setAdding(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-ink/45 p-3 backdrop-blur-[2px]" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby="clip-picker-title" className="flex max-h-[min(44rem,92vh)] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-border bg-card text-ink shadow-raised">
        <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-3.5">
          <h2 id="clip-picker-title" className="text-[1.0625rem] font-semibold tracking-tight">Add from your content library</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-ink"><X size={17} /></button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {items && items.length > 0 && <div className="mb-4"><RoleFilterTabs items={items} value={filter} onChange={setFilter} /></div>}
          {!items && (
            <div>
              <p className="sr-only" role="status">Loading your clips…</p>
              <div aria-hidden="true" className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                {[0, 1, 2, 3].map((index) => <Skeleton key={index} className="aspect-[4/5] rounded-lg" />)}
              </div>
            </div>
          )}
          {items && !items.length && !error && (
            <p className="py-10 text-center text-sm text-muted-foreground">
              No other clips yet. Clips you upload to any project appear in your <Link href="/content" className="underline underline-offset-2">content library</Link>.
            </p>
          )}
          <ClipGrid items={shown} selected={selected} onToggle={toggle} compact />
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-border bg-[#faf8f4] px-5 py-3">
          <p role={error ? "alert" : undefined} className={error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
            {error || (selected.size ? `${selected.size} selected` : "Select the clips to add")}
          </p>
          <Button
            type="button"
            onClick={() => void add()}
            disabled={!selected.size || adding}
            className="shrink-0"
          >
            {adding && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}
            {selected.size > 1 ? `Add ${selected.size} clips` : "Add clip"}
          </Button>
        </div>
      </div>
    </div>
  );
}
