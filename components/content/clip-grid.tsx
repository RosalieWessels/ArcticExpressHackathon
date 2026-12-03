"use client";

import { useState } from "react";
import { Check, Film } from "lucide-react";
import { mediaUrl } from "@/components/api";
import { clock } from "@/components/studio/media";
import { cn } from "@/lib/utils";
import type { ContentLibraryItem, FootageRole } from "@/types";

/** The most clips one project can take from the library at once (matches `maxClipsPerImport` on the server). */
export const maxClipsPerImport = 20;

export type RoleFilter = "all" | FootageRole;

export const roleOf = (item: ContentLibraryItem): FootageRole => item.asset.role ?? "clip";

/** All · Clips · B-roll, with counts. */
export function RoleFilterTabs({ items, value, onChange }: {
  items: ContentLibraryItem[];
  value: RoleFilter;
  onChange: (value: RoleFilter) => void;
}) {
  const tabs: { value: RoleFilter; label: string; count: number }[] = [
    { value: "all", label: "All", count: items.length },
    { value: "clip", label: "Clips", count: items.filter((item) => roleOf(item) === "clip").length },
    { value: "broll", label: "B-roll", count: items.filter((item) => roleOf(item) === "broll").length },
  ];
  return (
    <div role="tablist" aria-label="Filter by role" className="flex gap-1">
      {tabs.map((tab) => (
        <button
          key={tab.value}
          type="button"
          role="tab"
          aria-selected={value === tab.value}
          onClick={() => onChange(tab.value)}
          className={cn(
            "rounded-full px-3.5 py-1.5 text-sm transition-colors",
            value === tab.value ? "bg-foreground text-background" : "text-muted-foreground hover:bg-secondary hover:text-foreground",
          )}
        >
          {tab.label} <span className="tabular-nums opacity-70">{tab.count}</span>
        </button>
      ))}
    </div>
  );
}

/** Selectable clip tiles. Hovering a tile plays its preview without sound. */
export function ClipGrid({ items, selected, onToggle, footer, compact }: {
  items: ContentLibraryItem[];
  selected: Set<string>;
  onToggle: (assetId: string) => void;
  /** Extra controls under each tile, such as the role switch. */
  footer?: (item: ContentLibraryItem) => React.ReactNode;
  compact?: boolean;
}) {
  return (
    <ul className={cn("grid gap-3", compact
      ? "grid-cols-2 sm:grid-cols-3 md:grid-cols-4"
      : "grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]")}>
      {items.map((item) => (
        <ClipTile key={item.asset.id} item={item} selected={selected.has(item.asset.id)} onToggle={onToggle} footer={footer?.(item)} />
      ))}
    </ul>
  );
}

function ClipTile({ item, selected, onToggle, footer }: {
  item: ContentLibraryItem;
  selected: boolean;
  onToggle: (assetId: string) => void;
  footer?: React.ReactNode;
}) {
  const [duration, setDuration] = useState(item.asset.durationSeconds);
  const [broken, setBroken] = useState(false);
  const role = roleOf(item);
  const [first, ...others] = item.projects;

  return (
    <li className="flex flex-col">
      <button
        type="button"
        aria-pressed={selected}
        aria-label={`${selected ? "Deselect" : "Select"} ${item.asset.filename}`}
        onClick={() => onToggle(item.asset.id)}
        onMouseEnter={(event) => void event.currentTarget.querySelector("video")?.play().catch(() => undefined)}
        onMouseLeave={(event) => {
          const video = event.currentTarget.querySelector("video");
          if (video) { video.pause(); video.currentTime = 0.5; }
        }}
        className={cn(
          "group relative block aspect-[4/5] overflow-hidden rounded-2xl border bg-muted text-left outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-ring",
          selected ? "border-foreground ring-2 ring-foreground" : "border-border hover:border-foreground/40",
        )}
      >
        {broken ? (
          <span className="grid size-full place-items-center text-muted-foreground"><Film size={22} aria-hidden="true" /></span>
        ) : (
          <video
            src={`${mediaUrl(item.url)}#t=0.5`}
            muted
            loop
            playsInline
            preload="metadata"
            onLoadedMetadata={(event) => { if (Number.isFinite(event.currentTarget.duration)) setDuration(event.currentTarget.duration); }}
            onError={() => setBroken(true)}
            className="size-full object-cover"
          />
        )}
        <span className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/55 to-transparent" aria-hidden="true" />
        <span className={cn(
          "absolute left-2 top-2 rounded-full px-2 py-0.5 text-[0.7rem] font-semibold",
          role === "broll" ? "bg-aurora/90 text-white" : "bg-white/85 text-ink",
        )}>
          {role === "broll" ? "B-roll" : "Clip"}
        </span>
        <span className={cn(
          "absolute right-2 top-2 grid size-6 place-items-center rounded-full border-2 transition-colors",
          selected ? "border-foreground bg-foreground text-background" : "border-white/90 bg-black/20 text-transparent group-hover:bg-black/35",
        )} aria-hidden="true">
          <Check size={13} strokeWidth={3} />
        </span>
        {duration !== undefined && (
          <span className="absolute bottom-2 right-2 text-xs font-semibold tabular-nums text-white">{clock(duration)}</span>
        )}
      </button>
      <p className="mt-2 truncate text-sm font-semibold" title={item.asset.filename}>{item.asset.filename}</p>
      {first && (
        <p className="truncate text-xs text-muted-foreground" title={item.projects.map((project) => project.title).join(", ")}>
          {first.title}{others.length ? ` +${others.length} more` : ""}
        </p>
      )}
      {footer}
    </li>
  );
}
