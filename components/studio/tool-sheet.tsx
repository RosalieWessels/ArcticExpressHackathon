"use client";

import { useRef, useState, type PointerEvent, type ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The open tool's panel. On large screens it is docked to the right of the preview and timeline; below that it is a
 * bottom sheet that can be dragged down to close. It stays mounted when closed (only hidden), so suggestions being measured
 * or a half-typed script survives closing and switching tools.
 */
export function ToolSheet({ title, open, onClose, children }: {
  title?: string;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const drag = useRef<{ start: number; pointer: number } | null>(null);
  const [offset, setOffset] = useState(0);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    drag.current = { start: event.clientY, pointer: event.pointerId };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointer !== event.pointerId) return;
    setOffset(Math.max(0, event.clientY - drag.current.start));
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointer !== event.pointerId) return;
    const moved = event.clientY - drag.current.start;
    drag.current = null;
    setOffset(0);
    if (moved > 80) onClose();
  };

  return (
    <aside
      id="studio-tool-sheet"
      aria-label={title ? `${title} tool` : "Tool"}
      hidden={!open}
      style={offset ? { transform: `translateY(${offset}px)`, transition: "none" } : undefined}
      className={cn(
        "studio-sheet flex flex-col border border-[var(--studio-line)] bg-[var(--studio-panel)] text-[var(--studio-text)]",
        // Phones and tablets: a bottom sheet over the toolbar.
        "fixed inset-x-0 bottom-0 z-50 max-h-[70dvh] rounded-t-2xl border-b-0 shadow-[0_-1px_2px_rgb(23_20_15/0.05),0_-6px_12px_-2px_rgb(23_20_15/0.06),0_-24px_48px_-16px_rgb(23_20_15/0.14)] transition-transform",
        // Large screens: docked beside the editor.
        "lg:static lg:inset-x-auto lg:bottom-auto lg:z-auto lg:max-h-full lg:w-[24rem] lg:shrink-0 lg:self-stretch lg:rounded-2xl lg:border-b lg:shadow-card",
      )}
    >
      <div
        className="flex h-5 shrink-0 cursor-grab touch-none items-center justify-center active:cursor-grabbing lg:hidden"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        aria-hidden="true"
      >
        <span className="h-1 w-9 rounded-full bg-[var(--studio-line)]" />
      </div>
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--studio-line)] px-4 pb-2.5 lg:pt-3">
        <h2 className="font-display text-[1.25rem] leading-tight">{title}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={`Done with ${title ?? "tool"}`}
          title="Done"
          className="grid size-9 place-items-center rounded-full bg-ink text-primary-foreground shadow-xs transition-colors hover:bg-ink/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <Check size={18} strokeWidth={2.5} aria-hidden="true" />
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4">
        {children}
      </div>
    </aside>
  );
}
