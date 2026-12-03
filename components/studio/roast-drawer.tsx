"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A panel that slides in from the right over the Direction column. It does not block the page, so the video stays
 * playable while a roast seeks through it. It stays mounted when closed: a roast that is being written keeps going.
 */
export function RoastDrawer({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open, onClose]);

  if (!mounted) return null;
  // Portalled to <body>: a transformed ancestor would otherwise pin the fixed panel to the studio instead of the window.
  return createPortal(
    <aside
      id="roast-drawer"
      aria-label="Roast"
      aria-hidden={!open}
      inert={!open}
      className={cn(
        "fixed inset-y-0 right-0 z-[60] flex w-full max-w-[26rem] flex-col border-l border-border bg-card text-foreground shadow-[-30px_0_80px_-50px_rgb(29_25_21/0.55)] transition-transform duration-300 ease-out motion-reduce:transition-none",
        open ? "translate-x-0" : "translate-x-full",
      )}
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close roast"
        className="absolute right-3 top-3 z-10 grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-ink/[0.06] hover:text-foreground"
      >
        <X size={17} />
      </button>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6 pt-5">{children}</div>
    </aside>,
    document.body,
  );
}
