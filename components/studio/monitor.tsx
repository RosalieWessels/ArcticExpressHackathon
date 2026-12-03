"use client";

import { Check, Clapperboard, Download, RotateCcw, TriangleAlert } from "lucide-react";
import { useEffect, useState, type ReactNode, type Ref } from "react";
import { api } from "@/components/api";
import { cn } from "@/lib/utils";
import type { EditPreview, JobRecord, JobStatus } from "@/types";

// The statuses the editing worker reports, in order, in words a creator understands.
const steps: { status: JobStatus; label: string }[] = [
  { status: "initializing", label: "Preparing the workspace" },
  { status: "analyzing", label: "Reviewing your footage and style" },
  { status: "transcribing", label: "Transcribing what you say" },
  { status: "editing", label: "Assembling the cut" },
  { status: "rendering", label: "Rendering the video" },
  { status: "uploading", label: "Delivering the video" },
];

export const isActive = (job: JobRecord) => job.event.status !== "completed" && job.event.status !== "failed";

export function Monitor({ jobs, selectedId, videoUrl, hasFootage, onSelect, onRevise, videoRef, roast }: {
  /** Newest first. */
  jobs: JobRecord[];
  selectedId?: string;
  videoUrl?: string;
  hasFootage: boolean;
  onSelect: (jobId: string) => void;
  onRevise: (jobId: string) => void;
  /** The player of a finished version, so other panels can show a moment in it. */
  videoRef?: Ref<HTMLVideoElement>;
  /** Shown under a finished version's actions: the roast panel. */
  roast?: ReactNode;
}) {
  const number = (job: JobRecord) => jobs.length - jobs.indexOf(job);
  const selected = jobs.find((job) => job.id === selectedId);

  return (
    <div className="flex h-full flex-col">
      <div className="relative flex min-h-[22rem] flex-1 items-center justify-center overflow-hidden rounded-2xl bg-black/35 p-4 sm:min-h-[30rem]">
        {!selected && <Empty hasFootage={hasFootage} />}
        {selected && isActive(selected) && <LiveProgress key={selected.id} job={selected} version={number(selected)} />}
        {selected?.event.status === "failed" && (
          <div className="max-w-sm text-center">
            <TriangleAlert size={22} className="mx-auto text-lamp" aria-hidden="true" />
            <p className="mt-3 font-semibold">Version {number(selected)} didn&rsquo;t finish</p>
            <p className="mt-1 text-sm text-white/60">{selected.event.message ?? "The editor stopped before the video was ready."} Your {selected.credits} credits were returned. Adjust the description and start again.</p>
          </div>
        )}
        {selected?.event.status === "completed" && (videoUrl ? (
          <video ref={videoRef} key={videoUrl} src={videoUrl} controls playsInline className="max-h-[34rem] max-w-full rounded-xl bg-black shadow-[0_30px_80px_-30px_rgb(0_0_0/0.9)]" aria-label={`Version ${number(selected)}`} />
        ) : (
          <p className="text-sm text-white/50">Loading version {number(selected)}…</p>
        ))}
      </div>

      {selected?.event.status === "completed" && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-white/60">
            Version {number(selected)}{selected.revisionOf ? `, a revision of version ${jobs.findIndex((job) => job.id === selected.revisionOf) >= 0 ? number(jobs.find((job) => job.id === selected.revisionOf)!) : "an earlier cut"}` : ""}
          </p>
          <div className="flex gap-2">
            {videoUrl && (
              <a href={videoUrl} download className="flex items-center gap-1.5 rounded-full border border-white/15 px-3.5 py-2 text-sm hover:bg-white/[0.06]">
                <Download size={14} aria-hidden="true" />Download
              </a>
            )}
            <button type="button" onClick={() => onRevise(selected.id)} className="flex items-center gap-1.5 rounded-full bg-white px-3.5 py-2 text-sm font-semibold text-ink hover:bg-snow">
              <RotateCcw size={14} aria-hidden="true" />Revise
            </button>
          </div>
        </div>
      )}

      {selected?.event.status === "completed" && roast}

      {jobs.length > 0 && (
        <div className="mt-5">
          <p className="text-sm text-white/50">Versions</p>
          <ol className="mt-2 flex gap-2 overflow-x-auto pb-1">
            {jobs.map((job) => {
              const active = isActive(job);
              const on = job.id === selectedId;
              return (
                <li key={job.id} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => onSelect(job.id)}
                    aria-current={on ? "true" : undefined}
                    className={cn(
                      "min-w-36 rounded-xl border px-3 py-2 text-left transition-colors",
                      on ? "border-white/40 bg-white/[0.08]" : "border-white/10 hover:border-white/25",
                    )}
                  >
                    <span className="block text-sm font-medium">Version {number(job)}</span>
                    <span className={cn("mt-0.5 flex items-center gap-1.5 text-xs", active ? "text-lamp" : job.event.status === "failed" ? "text-[#ffb4a6]" : "text-white/50")}>
                      {active && <span className="size-1.5 animate-pulse rounded-full bg-lamp" />}
                      {active ? `${job.event.progress}%` : job.event.status === "failed" ? "Didn’t finish" : "Ready"}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </div>
  );
}

function Empty({ hasFootage }: { hasFootage: boolean }) {
  return (
    <div className="max-w-xs text-center">
      <Clapperboard size={26} strokeWidth={1.5} className="mx-auto text-white/40" aria-hidden="true" />
      <p className="mt-3 font-semibold">{hasFootage ? "Ready when you are" : "Start with your footage"}</p>
      <p className="mt-1 text-sm text-white/55">
        {hasFootage
          ? "Describe the video on the right and start the edit. Each version appears here."
          : "Drop your clips, B-roll and a style reference on the left. Then describe the video you want."}
      </p>
    </div>
  );
}

function LiveProgress({ job, version }: { job: JobRecord; version: number }) {
  const stage = "preview" in job.event ? job.event.preview : undefined;
  const [frame, setFrame] = useState<{ preview: EditPreview; url: string }>();

  useEffect(() => {
    if (!stage) return;
    const request = new AbortController();
    api<{ preview: EditPreview; url: string }>(`/api/jobs/${encodeURIComponent(job.id)}/preview`, {
      signal: request.signal,
    }).then((result) => {
      if (!request.signal.aborted) setFrame(result);
    }).catch(() => undefined);
    return () => request.abort();
  }, [job.id, stage]);

  return (
    <div className="grid w-full justify-items-center gap-5">
      {frame && (
        <figure className="grid min-w-0 max-w-full justify-items-center gap-2">
          <img
            src={frame.url}
            alt={frame.preview === "styled" ? "Frame from the edit with styled captions" : "Frame from the uploaded footage"}
            className="max-h-60 max-w-full rounded-xl object-contain"
            onError={() => setFrame((current) => current?.url === frame.url ? undefined : current)}
          />
          <figcaption className="text-xs text-white/65">
            Live preview · {frame.preview === "styled" ? "Caption styling" : "Source footage"}
          </figcaption>
        </figure>
      )}
      <Progress job={job} version={version} />
    </div>
  );
}

function Progress({ job, version }: { job: JobRecord; version: number }) {
  const current = steps.findIndex((step) => step.status === job.event.status);
  return (
    <div className="w-full max-w-sm" aria-live="polite">
      <p className="flex items-baseline justify-between">
        <span className="font-semibold">Editing version {version}</span>
        <span className="text-sm tabular-nums text-lamp">{job.event.progress}%</span>
      </p>
      <span className="mt-3 block h-1 overflow-hidden rounded-full bg-white/10">
        <span className="block h-full rounded-full bg-lamp transition-[width] duration-500" style={{ width: `${Math.max(3, job.event.progress)}%` }} />
      </span>
      <ol className="mt-5 flex flex-col gap-2.5">
        {steps.map((step, index) => {
          const state = job.event.status === "queued" ? "next" : index < current ? "done" : index === current ? "now" : "next";
          return (
            <li key={step.status} className={cn("flex items-center gap-3 text-sm", state === "next" && "text-white/35")}>
              <span className={cn(
                "grid size-5 shrink-0 place-items-center rounded-full border",
                state === "done" && "border-white bg-white text-ink",
                state === "now" && "border-lamp bg-lamp/20",
                state === "next" && "border-white/20",
              )}>
                {state === "done" && <Check size={12} strokeWidth={3} />}
                {state === "now" && <span className="size-1.5 animate-pulse rounded-full bg-lamp" />}
              </span>
              {step.label}
            </li>
          );
        })}
      </ol>
      {job.event.status === "queued" && <p className="mt-4 text-sm text-white/50">Waiting for an editing machine to start.</p>}
    </div>
  );
}
