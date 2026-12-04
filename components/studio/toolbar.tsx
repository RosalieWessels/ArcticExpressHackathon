"use client";

import { AudioLines, Captions, Clapperboard, Layers, Lightbulb, RotateCcw, Sparkles, type LucideIcon } from "lucide-react";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";

export type ToolId = "media" | "ai" | "captions" | "audio" | "suggestions" | "versions";

export const toolTitles: Record<ToolId, string> = {
  media: "Media",
  ai: "AI edit",
  captions: "Captions",
  audio: "Audio",
  suggestions: "Suggestions",
  versions: "Versions",
};

const tools: { id: ToolId | "revise"; label: string; icon: LucideIcon }[] = [
  { id: "media", label: "Media", icon: Clapperboard },
  { id: "ai", label: "AI edit", icon: Sparkles },
  { id: "captions", label: "Captions", icon: Captions },
  { id: "audio", label: "Audio", icon: AudioLines },
  { id: "suggestions", label: "Suggestions", icon: Lightbulb },
  { id: "revise", label: "Revise", icon: RotateCcw },
  { id: "versions", label: "Versions", icon: Layers },
];

/** The row of tools under the timeline: icon over label; the open tool turns ink with a blue bar. */
export function Toolbar({ active, onOpen, onRevise, canRevise }: {
  active?: ToolId;
  onOpen: (tool: ToolId) => void;
  onRevise: () => void;
  /** The selected version is finished, so it can be revised. */
  canRevise: boolean;
}) {
  return (
    <nav aria-label="Editing tools" className="studio-toolbar overflow-x-auto border-t border-[var(--studio-line)] bg-[var(--studio-panel)]">
      <ul className="mx-auto flex h-[4.25rem] w-max min-w-full items-stretch justify-between gap-0 px-1 sm:justify-center sm:gap-2 sm:px-2">
        {tools.map(({ id, label, icon: Icon }) => {
          const on = id === active;
          const disabled = id === "revise" && !canRevise;
          return (
            <li key={id} className="flex">
              <button
                type="button"
                onClick={() => (id === "revise" ? onRevise() : onOpen(id))}
                disabled={disabled}
                aria-pressed={id === "revise" ? undefined : on}
                aria-controls={id === "revise" ? undefined : "studio-tool-sheet"}
                title={disabled ? "Revise needs a finished version" : undefined}
                className={cn(
                  "relative flex w-[3.25rem] flex-col items-center justify-center gap-1 rounded-lg text-[0.6875rem] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:w-[4.5rem]",
                  on ? "text-[var(--studio-text)]" : "text-[var(--studio-muted)] hover:bg-[var(--studio-raised)] hover:text-[var(--studio-text)]",
                  disabled && "cursor-not-allowed text-[var(--studio-faint)] hover:bg-transparent hover:text-[var(--studio-faint)]",
                )}
              >
                <span className="relative">
                  <Icon size={24} strokeWidth={1.75} aria-hidden="true" />
                  {id === "ai" && !on && (
                    <span className="absolute -right-1 -top-0.5 size-2 rounded-full bg-[var(--studio-live)] ring-2 ring-[var(--studio-panel)]" aria-hidden="true" />
                  )}
                </span>
                <span className="whitespace-nowrap">{label}</span>
                {on && (
                  <motion.span
                    layoutId="studio-tool-indicator"
                    className="absolute bottom-1 h-0.5 w-5 rounded-full bg-[var(--studio-select)]"
                    transition={{ type: "spring", stiffness: 520, damping: 40 }}
                    aria-hidden="true"
                  />
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
