"use client";

import { Check, Clapperboard, Download, Flame, Loader2, RotateCcw, TriangleAlert } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useState, type ReactNode, type Ref } from "react";
import { api, mediaUrl, message } from "@/components/api";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { RoastDrawer } from "./roast-drawer";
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

const ease = [0.16, 1, 0.3, 1] as const;

export const isActive = (job: JobRecord) => job.event.status !== "completed" && job.event.status !== "failed";

export function Monitor({ jobs, selectedId, hasFootage, onSelect, onRevise, videoRef, roast }: {
  /** Newest first. */
  jobs: JobRecord[];
  selectedId?: string;
  hasFootage: boolean;
  onSelect: (jobId: string) => void;
  onRevise: (jobId: string) => void;
  /** The player of a finished version, so other panels can show a moment in it. */
  videoRef?: Ref<HTMLVideoElement>;
  /** The roast panel for a finished version, opened from the flame icon next to Download and Revise. */
  roast?: ReactNode;
}) {
  const [roastOpen, setRoastOpen] = useState(false);
  const closeRoast = useCallback(() => setRoastOpen(false), []);
  const number = (job: JobRecord) => jobs.length - jobs.indexOf(job);
  const selected = jobs.find((job) => job.id === selectedId);
  const previous = selected?.revisionOf ? jobs.find((job) => job.id === selected.revisionOf) : undefined;
  const completedId = selected?.event.status === "completed" ? selected.id : undefined;
  const captions = selected?.event.status === "completed" ? selected.event.result.captions : undefined;
  const [playback, setPlayback] = useState<{ jobId: string; url?: string; error?: string }>();
  const [retry, setRetry] = useState(0);
  const currentPlayback = playback?.jobId === completedId ? playback : undefined;
  const videoUrl = currentPlayback?.url;

  useEffect(() => {
    setPlayback(undefined);
    if (!completedId) return;
    const controller = new AbortController();
    api<{ url: string }>(`/api/jobs/${completedId}/video`, { signal: controller.signal })
      .then(({ url }) => {
        if (!controller.signal.aborted) setPlayback({ jobId: completedId, url: mediaUrl(url) });
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setPlayback({ jobId: completedId, error: message(failure) });
      });
    return () => controller.abort();
  }, [completedId, retry]);

  return (
    <div className="flex h-full flex-col">
      <PanelHeader
        title="Preview"
        description={jobs.length ? `${jobs.length} ${jobs.length === 1 ? "version" : "versions"} of this video` : "Each version of the edit plays here."}
      />

      {jobs.length > 0 && (
        <div className="flex items-center gap-3 border-b border-border px-4 py-2">
          <span className="shrink-0 text-[0.8125rem] text-muted-foreground">Versions</span>
          <ol aria-label="Versions" className="flex min-w-0 gap-0.5 overflow-x-auto rounded-md bg-muted p-0.5">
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
                      "relative flex min-h-10 items-center gap-2 rounded-[6px] px-2.5 text-sm transition-colors sm:min-h-8",
                      on ? "text-ink" : "text-muted-foreground hover:text-ink",
                    )}
                  >
                    {on && (
                      <motion.span
                        layoutId="studio-version"
                        aria-hidden="true"
                        className="absolute inset-0 rounded-[6px] bg-card shadow-[0_0_0_1px_var(--border),var(--shadow-xs)]"
                        transition={{ duration: 0.22, ease }}
                      />
                    )}
                    <span className="relative font-medium">Version {number(job)}</span>
                    <span className={cn(
                      "relative flex items-center gap-1 rounded-sm px-1.5 py-px text-xs tabular-nums",
                      active ? "bg-lamp/15 text-ochre" : job.event.status === "failed" ? "bg-destructive/10 text-destructive" : "bg-aurora/10 text-aurora",
                    )}>
                      <span className={cn("size-1.5 rounded-full", active ? "animate-pulse bg-lamp" : job.event.status === "failed" ? "bg-destructive" : "bg-aurora")} aria-hidden="true" />
                      {active ? `${job.event.progress}%` : job.event.status === "failed" ? "Didn’t finish" : "Ready"}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      )}

      <div className="flex flex-1 flex-col p-3 sm:p-4">
        <div className="studio-stage on-night relative flex min-h-[22rem] flex-1 items-center justify-center overflow-hidden rounded-xl p-4 text-white sm:min-h-[30rem] sm:p-6">
          <motion.div
            key={selected?.id ?? "empty"}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.25, ease }}
            className="flex w-full items-center justify-center"
          >
            {!selected && <Empty hasFootage={hasFootage} />}
            {selected && isActive(selected) && <LiveProgress key={selected.id} job={selected} version={number(selected)} />}
            {selected?.event.status === "failed" && (
              <div className="max-w-sm text-center">
                <span className="mx-auto grid size-10 place-items-center rounded-full bg-lamp/10 ring-1 ring-lamp/25">
                  <TriangleAlert size={18} className="text-lamp" aria-hidden="true" />
                </span>
                <p className="mt-3 font-semibold">Version {number(selected)} didn&rsquo;t finish</p>
                <p className="mt-1 text-sm leading-relaxed text-white/60">{selected.event.message ?? "The editor stopped before the video was ready."} Your {selected.credits} credits were returned. Adjust the description and start again.</p>
              </div>
            )}
            {selected?.event.status === "completed" && (videoUrl ? (
              <video ref={videoRef} key={selected.id} src={videoUrl} controls playsInline
                onError={() => setPlayback({ jobId: selected.id, error: "This preview couldn’t play." })}
                className="max-h-[34rem] max-w-full rounded-lg bg-black" aria-label={`Version ${number(selected)}`} />
            ) : currentPlayback?.error ? (
              <div className="text-center text-sm text-white/60">
                <p role="alert">{currentPlayback.error}</p>
                <button type="button" className={cn(buttonVariants({ variant: "glass" }), "mt-3")} onClick={() => setRetry((current) => current + 1)}>Retry preview</button>
              </div>
            ) : (
              <p className="flex items-center gap-2 text-sm text-white/55"><Loader2 size={14} className="animate-spin" aria-hidden="true" />Loading version {number(selected)}…</p>
            ))}
          </motion.div>
        </div>

        {selected?.event.status === "completed" && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 text-sm">
              <p className="font-medium">Version {number(selected)}{selected.revisionOf ? <span className="font-normal text-muted-foreground">{`, revised from ${previous ? `version ${number(previous)}` : "an earlier cut"}`}</span> : ""}</p>
              {captions?.broll && (
                <p className="mt-0.5 text-[0.8125rem] text-muted-foreground">
                  {captions.broll.used
                    ? `Cut to B-roll ${captions.broll.used} ${captions.broll.used === 1 ? "time" : "times"}`
                    : "No B-roll cutaways fit this edit"} ({captions.broll.sent} {captions.broll.sent === 1 ? "clip" : "clips"} sent)
                </p>
              )}
              {captions && captions.referencesRequested > 0 && (
                <p className="mt-0.5 text-[0.8125rem] text-muted-foreground">
                  Analyzed {captions.referencesAnalyzed} of {captions.referencesRequested} style {captions.referencesRequested === 1 ? "reference" : "references"}
                </p>
              )}
            </div>
            <div className="flex gap-2">
              {roast && (
                <button
                  type="button"
                  onClick={() => setRoastOpen((open) => !open)}
                  aria-label={`Roast version ${number(selected)}`}
                  title="Roast this version"
                  aria-expanded={roastOpen}
                  aria-controls="roast-drawer"
                  className={cn(buttonVariants({ variant: "outline" }), "px-2.5", roastOpen && "border-lamp/60 bg-lamp/15 text-ochre")}
                >
                  <Flame size={15} aria-hidden="true" />
                </button>
              )}
              {videoUrl && (
                <a href={videoUrl} download className={buttonVariants({ variant: "outline" })}>
                  <Download size={14} aria-hidden="true" />Download
                </a>
              )}
              <button type="button" onClick={() => onRevise(selected.id)} className={buttonVariants()}>
                <RotateCcw size={14} aria-hidden="true" />Revise
              </button>
            </div>
          </div>
        )}

        {selected?.event.status === "completed" && roast && (
          <RoastDrawer open={roastOpen} onClose={closeRoast}>{roast}</RoastDrawer>
        )}
      </div>
    </div>
  );
}

/** A panel's title bar: 17px title and one line of help. */
export function PanelHeader({ title, description, children }: { title: string; description?: string; children?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-3">
      <div className="min-w-0">
        <h2 className="text-[1.0625rem] font-semibold leading-snug tracking-tight">{title}</h2>
        {description && <p className="mt-0.5 text-[0.8125rem] text-muted-foreground">{description}</p>}
      </div>
      {children}
    </div>
  );
}

function Empty({ hasFootage }: { hasFootage: boolean }) {
  return (
    <div className="max-w-xs text-center">
      <span className="mx-auto grid size-11 place-items-center rounded-full bg-white/[0.05] ring-1 ring-white/10">
        <Clapperboard size={20} strokeWidth={1.5} className="text-white/60" aria-hidden="true" />
      </span>
      <p className="mt-4 font-medium text-white/90">{hasFootage ? "Ready when you are" : "Start with your footage"}</p>
      <p className="mt-1 text-sm leading-relaxed text-white/50">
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
    <div className="grid w-full justify-items-center gap-6">
      <AnimatePresence>
        {frame && (
          <motion.figure
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, ease }}
            className="grid min-w-0 max-w-full justify-items-center gap-2.5"
          >
            <img
              src={frame.url}
              alt={frame.preview === "styled" ? "Frame from the edit with styled captions" : "Frame from the uploaded footage"}
              className="max-h-60 max-w-full rounded-lg object-contain shadow-[0_0_0_1px_rgb(255_255_255/0.07),0_20px_50px_-20px_rgb(0_0_0/0.8)]"
              onError={() => setFrame((current) => current?.url === frame.url ? undefined : current)}
            />
            <figcaption className="flex items-center gap-2 text-xs text-white/55">
              <span className="flex items-center gap-1.5 rounded-sm bg-lamp/15 px-1.5 py-px text-lamp">
                <span className="size-1.5 animate-pulse rounded-full bg-lamp" aria-hidden="true" />Live preview
              </span>
              {frame.preview === "styled" ? "Caption styling" : "Source footage"}
            </figcaption>
          </motion.figure>
        )}
      </AnimatePresence>
      <Progress job={job} version={version} />
    </div>
  );
}

function Progress({ job, version }: { job: JobRecord; version: number }) {
  const current = steps.findIndex((step) => step.status === job.event.status);
  return (
    <div className="w-full max-w-sm" aria-live="polite">
      <p className="flex items-baseline justify-between gap-3">
        <span className="font-medium text-white/90">
          {job.event.status === "queued" ? "Starting edit" : "Editing"}
          <span className="ml-2 font-normal text-white/45">Version {version}</span>
        </span>
        <span className="text-sm font-medium tabular-nums text-lamp">{job.event.progress}%</span>
      </p>
      <span className="mt-3 block h-1 overflow-hidden rounded-full bg-white/10">
        <motion.span
          className="block h-full rounded-full bg-lamp shadow-[0_0_12px_rgb(196_154_72/0.6)]"
          initial={false}
          animate={{ width: `${Math.max(3, job.event.progress)}%` }}
          transition={{ duration: 0.5, ease }}
        />
      </span>
      <ol className="mt-5 flex flex-col gap-2.5">
        {steps.map((step, index) => {
          const state = job.event.status === "queued" ? "next" : index < current ? "done" : index === current ? "now" : "next";
          return (
            <li key={step.status} className={cn("flex items-center gap-3 text-sm", state === "next" ? "text-white/40" : state === "now" ? "text-white" : "text-white/70")}>
              <span className={cn(
                "grid size-5 shrink-0 place-items-center rounded-full border transition-colors",
                state === "done" && "border-aurora bg-aurora text-white",
                state === "now" && "border-lamp bg-lamp/20",
                state === "next" && "border-white/15",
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
