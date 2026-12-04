"use client";

import Link from "next/link";
import { ChevronDown, X } from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { revisedFrom, VersionStatus, versionNumber } from "./versions";
import type { JobRecord } from "@/types";

/** Close, the project title with its versions menu, style and credits, and Export. */
export function TopBar({ title, jobs, selectedId, onSelect, locked, styleName, credits, exportUrl, exportName }: {
  title?: string;
  /** Newest first. */
  jobs: JobRecord[];
  selectedId?: string;
  onSelect: (jobId: string) => void;
  locked: boolean;
  styleName?: string;
  credits?: number;
  /** The selected finished version's file, when there is one. */
  exportUrl?: string;
  exportName?: string;
}) {
  const selected = jobs.find((job) => job.id === selectedId);
  const chip = "flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-[var(--studio-line)] bg-[var(--studio-panel)] px-2.5 text-xs text-[var(--studio-muted)] shadow-xs";

  return (
    <header className="grid h-[3.25rem] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 px-2 sm:px-3">
      <Link href="/projects" aria-label="Close editor" title="Back to projects"
        className="grid size-10 place-items-center rounded-full text-[var(--studio-text)] transition-colors hover:bg-[var(--studio-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <X size={24} strokeWidth={1.75} aria-hidden="true" />
      </Link>

      <div className="flex min-w-0 justify-center">
        <DropdownMenu>
          <DropdownMenuTrigger
            disabled={locked}
            aria-label={`${title ?? "Project"}: choose a version`}
            className="flex min-w-0 max-w-full items-center gap-1.5 rounded-lg px-3 py-1 text-[var(--studio-text)] transition-colors hover:bg-[var(--studio-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-[var(--studio-raised)]"
          >
            <span className="grid min-w-0 text-center leading-tight">
              <span className="truncate font-display text-[1.125rem] sm:text-[1.25rem]">{title ?? "Project"}</span>
              {selected && (
                <span className="truncate text-[0.6875rem] text-[var(--studio-muted)]">Version {versionNumber(jobs, selected)} of {jobs.length}</span>
              )}
            </span>
            <ChevronDown size={18} strokeWidth={2} className="shrink-0 text-[var(--studio-muted)]" aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="center" sideOffset={6}
            className="studio-dark w-72 rounded-lg border-[var(--studio-line)] bg-[var(--studio-panel)] p-1.5 text-[var(--studio-text)] shadow-raised">
            <DropdownMenuLabel className="px-2.5 pb-1 pt-1.5 text-xs font-medium text-[var(--studio-muted)]">Versions</DropdownMenuLabel>
            {jobs.length ? (
              <DropdownMenuRadioGroup value={selectedId} onValueChange={onSelect}>
                {jobs.map((job) => {
                  const from = revisedFrom(jobs, job);
                  return (
                    <DropdownMenuRadioItem key={job.id} value={job.id}
                      className="rounded-md py-2 pl-8 pr-2.5 focus:bg-[var(--studio-raised)] focus:text-[var(--studio-text)] [&>span:first-child]:text-[var(--studio-select)]">
                      <span className="grid min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-3">
                          <span className="font-semibold">Version {versionNumber(jobs, job)}</span>
                          <VersionStatus job={job} />
                        </span>
                        {from && <span className="truncate text-xs text-[var(--studio-muted)]">{from}</span>}
                      </span>
                    </DropdownMenuRadioItem>
                  );
                })}
              </DropdownMenuRadioGroup>
            ) : (
              <>
                <DropdownMenuSeparator className="bg-[var(--studio-line)]" />
                <DropdownMenuItem disabled className="px-2.5 text-[var(--studio-muted)]">No versions yet. Start an edit in AI edit.</DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="flex items-center gap-1.5">
        {styleName && <span className={cn(chip, "hidden max-w-[10rem] md:flex")} title="This project's style"><span className="truncate">{styleName}</span></span>}
        {credits !== undefined && (
          <span className={chip} title={`${credits} credits`}>
            <span className="size-1.5 rounded-full bg-lamp" aria-hidden="true" />
            <span className="font-medium tabular-nums text-ochre">{credits}</span>
            <span className="sr-only">credits</span>
          </span>
        )}
        {exportUrl ? (
          <a href={exportUrl} download={exportName}
            className={buttonVariants()}>
            Export
          </a>
        ) : (
          <button type="button" aria-disabled="true" title="Export becomes available when a version is ready"
            className="flex h-9 cursor-not-allowed items-center rounded-md border border-[var(--studio-line)] bg-[var(--studio-raised)] px-[0.95rem] text-sm font-medium text-[var(--studio-faint)]">
            Export
          </button>
        )}
      </div>
    </header>
  );
}
