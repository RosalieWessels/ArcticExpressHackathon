"use client";

import { Check, Layers } from "lucide-react";
import { cn } from "@/lib/utils";
import { isActive } from "./monitor";
import type { JobRecord } from "@/types";

/** Version numbers count up from the first edit; `jobs` is newest first. */
export const versionNumber = (jobs: JobRecord[], job: JobRecord) => jobs.length - jobs.indexOf(job);

/** "42%", "Ready" or "Didn’t finish", with a coloured dot. */
export function VersionStatus({ job, className }: { job: JobRecord; className?: string }) {
  const active = isActive(job);
  const failed = job.event.status === "failed";
  return (
    <span className={cn("flex items-center gap-1.5 text-xs tabular-nums", active ? "text-ochre" : failed ? "text-destructive" : "text-[var(--studio-muted)]", className)}>
      <span className={cn("size-1.5 rounded-full", active ? "animate-pulse bg-lamp" : failed ? "bg-destructive" : "bg-aurora")} aria-hidden="true" />
      {active ? `${job.event.progress}%` : failed ? "Didn’t finish" : "Ready"}
    </span>
  );
}

/** "revised from version 2", when a version is a revision. */
export function revisedFrom(jobs: JobRecord[], job: JobRecord) {
  if (!job.revisionOf) return undefined;
  const previous = jobs.find((entry) => entry.id === job.revisionOf);
  return `Revised from ${previous ? `version ${versionNumber(jobs, previous)}` : "an earlier cut"}`;
}

/** What a finished version did with captions, B-roll and style references, in words. */
export function VersionSummary({ job }: { job: JobRecord }) {
  const captions = job.event.status === "completed" ? job.event.result.captions : undefined;
  if (!captions) return null;
  return (
    <span className="grid gap-0.5 text-[0.8125rem] text-[var(--studio-muted)]">
      {captions.broll && (
        <span>
          {captions.broll.used
            ? `Cut to B-roll ${captions.broll.used} ${captions.broll.used === 1 ? "time" : "times"}`
            : "No B-roll cutaways fit this edit"} ({captions.broll.sent} {captions.broll.sent === 1 ? "clip" : "clips"} sent)
        </span>
      )}
      {captions.referencesRequested > 0 && (
        <span>
          Analyzed {captions.referencesAnalyzed} of {captions.referencesRequested} style {captions.referencesRequested === 1 ? "reference" : "references"}
        </span>
      )}
    </span>
  );
}

/** Every version of the video, newest first. Choosing one shows it in the preview. */
export function VersionsPanel({ jobs, selectedId, onSelect }: {
  jobs: JobRecord[];
  selectedId?: string;
  onSelect: (jobId: string) => void;
}) {
  if (!jobs.length) {
    return (
      <div className="grid justify-items-center gap-2 py-8 text-center">
        <Layers size={22} strokeWidth={1.75} className="text-[var(--studio-faint)]" aria-hidden="true" />
        <p className="text-[0.9375rem] font-semibold">No versions yet</p>
        <p className="max-w-[16rem] text-[0.8125rem] text-[var(--studio-muted)]">Each edit you start in AI edit becomes a version you can play, improve and revise.</p>
      </div>
    );
  }
  return (
    <ol aria-label="Versions" className="grid gap-1.5">
      {jobs.map((job) => {
        const on = job.id === selectedId;
        const from = revisedFrom(jobs, job);
        return (
          <li key={job.id}>
            <button
              type="button"
              onClick={() => onSelect(job.id)}
              aria-current={on ? "true" : undefined}
              className={cn(
                "flex w-full items-start gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                on ? "border-[var(--studio-select)] bg-cobalt/[0.05] shadow-xs" : "border-[var(--studio-line)] bg-[var(--studio-panel)] hover:border-input hover:bg-muted/60",
              )}
            >
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-3">
                  <span className="text-[0.9375rem] font-semibold">Version {versionNumber(jobs, job)}</span>
                  <VersionStatus job={job} />
                </span>
                {from && <span className="mt-0.5 block text-[0.8125rem] text-[var(--studio-muted)]">{from}</span>}
                {on && <span className="mt-1 block"><VersionSummary job={job} /></span>}
              </span>
              <Check size={16} className={cn("mt-1 shrink-0 text-[var(--studio-select)]", !on && "invisible")} aria-hidden="true" />
            </button>
          </li>
        );
      })}
    </ol>
  );
}
