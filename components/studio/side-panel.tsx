"use client";

import type { ReactNode } from "react";
import { AudioLines, Captions, ChevronDown, Clapperboard, Lightbulb, Sparkles, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type SectionId = "media" | "ai" | "captions" | "audio" | "suggestions";

export const sectionIcons: Record<SectionId, LucideIcon> = {
  media: Clapperboard,
  ai: Sparkles,
  captions: Captions,
  audio: AudioLines,
  suggestions: Lightbulb,
};

export const sectionDomId = (id: SectionId) => `studio-section-${id}`;

/**
 * Everything you can do to the video, in one scrolling column: on large screens it's docked to the right of the preview
 * and timeline, below that it follows the timeline down the page.
 */
export function SidePanel({ inert, children }: { inert?: boolean; children: ReactNode }) {
  return (
    <aside
      aria-label="Edit your video"
      inert={inert}
      className={cn(
        "flex flex-col border-y border-[var(--studio-line)] bg-[var(--studio-panel)] text-[var(--studio-text)] inert:opacity-60",
        "lg:w-[24rem] lg:shrink-0 lg:self-stretch lg:overflow-y-auto lg:overscroll-contain lg:rounded-2xl lg:border-x lg:shadow-card",
      )}
    >
      {children}
    </aside>
  );
}

/**
 * One collapsible section. It stays mounted while collapsed (only hidden and inert), so suggestions being measured or a
 * half-typed script survive closing it.
 */
export function PanelSection({ id, title, summary, open, onToggle, children }: {
  id: SectionId;
  title: string;
  /** A few words shown next to the title, e.g. "2 clips" or "After your first edit". */
  summary?: string;
  open: boolean;
  onToggle: (id: SectionId) => void;
  children: ReactNode;
}) {
  const Icon = sectionIcons[id];
  const bodyId = `${sectionDomId(id)}-body`;
  return (
    <section id={sectionDomId(id)} aria-labelledby={`${sectionDomId(id)}-title`} className="scroll-mt-2 border-t border-[var(--studio-line)] first:border-t-0">
      <h2 id={`${sectionDomId(id)}-title`} className={cn("sticky top-0 z-10 bg-[var(--studio-panel)]", open && "shadow-[0_1px_0_var(--studio-line)]")}>
        <button
          type="button"
          onClick={() => onToggle(id)}
          aria-expanded={open}
          aria-controls={bodyId}
          className="flex min-h-14 w-full items-center gap-3 px-4 text-left transition-colors hover:bg-[var(--studio-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <Icon size={20} strokeWidth={1.75} className="shrink-0 text-[var(--studio-muted)]" aria-hidden="true" />
          <span className="font-display text-[1.125rem] leading-tight">{title}</span>
          {summary && <span className="ml-auto min-w-0 truncate text-[0.8125rem] text-[var(--studio-muted)]">{summary}</span>}
          <ChevronDown
            size={16}
            className={cn("shrink-0 text-[var(--studio-muted)] transition-transform duration-200 motion-reduce:transition-none", !summary && "ml-auto", open && "rotate-180")}
            aria-hidden="true"
          />
        </button>
      </h2>
      <div
        id={bodyId}
        inert={!open}
        className={cn(
          "grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none",
          open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="px-4 pb-6 pt-3">{children}</div>
        </div>
      </div>
    </section>
  );
}
