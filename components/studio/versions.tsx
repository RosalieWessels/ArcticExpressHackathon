"use client";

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
