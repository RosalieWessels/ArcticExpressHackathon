"use client";

import { Check, Clapperboard, FileText, Loader2, Play, TriangleAlert } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState, type Ref, type SyntheticEvent } from "react";
import { api, message } from "@/components/api";
import { useAdmin } from "@/components/use-admin";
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

const ease = [0.16, 1, 0.3, 1] as const;

export const isActive = (job: JobRecord) => job.event.status !== "completed" && job.event.status !== "failed";

type VideoHandlers = Partial<Record<
  "onLoadedMetadata" | "onDurationChange" | "onTimeUpdate" | "onSeeked" | "onPlay" | "onPause" | "onEnded" | "onVolumeChange" | "onEmptied",
  (event: SyntheticEvent<HTMLVideoElement>) => void
>>;

/**
 * The 9:16 preview frame: what to do first, the live progress of a running edit, a failed edit, or the finished video.
 * The video has no native controls: the playback row and the timeline drive it, and a click toggles play.
 */
export function Monitor({ selected, submitting, version, hasFootage, playback, videoRef, videoHandlers, playing, onTogglePlay }: {
  selected?: JobRecord;
  submitting: boolean;
  /** The selected version's number. */
  version?: number;
  hasFootage: boolean;
  playback: { url?: string; error?: string; retry: () => void; fail: (jobId: string, error: string) => void };
  videoRef: Ref<HTMLVideoElement>;
  videoHandlers: VideoHandlers;
  playing: boolean;
  onTogglePlay: () => void;
}) {
  const admin = useAdmin();
  return (
    <div className="flex justify-center px-3 pt-2 sm:px-4 lg:min-h-0 lg:flex-1">
      <div className="relative flex aspect-[9/16] h-[min(52vh,34rem)] max-w-full lg:h-full lg:max-h-[42rem] items-center justify-center overflow-hidden rounded-xl bg-[var(--studio-stage)] text-white shadow-raised ring-1 ring-[rgb(23_20_15/0.1)]">
        <motion.div
          key={submitting ? "submitting" : selected?.id ?? "empty"}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.25, ease }}
          className="flex size-full items-center justify-center"
        >
          {submitting && <p role="status" className="flex items-center gap-2 text-sm text-white/80"><Loader2 size={16} className="animate-spin" aria-hidden="true" />Starting edit…</p>}
          {!submitting && !selected && <Empty hasFootage={hasFootage} />}
          {!submitting && selected && isActive(selected) && <LiveProgress key={selected.id} job={selected} version={version ?? 1} />}
          {!submitting && selected?.event.status === "failed" && (
            <div className="px-5 text-center">
              <span className="mx-auto grid size-10 place-items-center rounded-full bg-destructive/30 ring-1 ring-destructive/60">
                <TriangleAlert size={18} className="text-white/90" aria-hidden="true" />
              </span>
              <p className="mt-3 text-[0.9375rem] font-semibold">Version {version} didn&rsquo;t finish</p>
              <p className="mt-1 text-[0.8125rem] leading-relaxed text-white/60">{selected.event.message ?? "The editor stopped before the video was ready."} Your {selected.credits} credits were returned. Adjust the description and start again.</p>
            </div>
          )}
          {!submitting && selected?.event.status === "completed" && (playback.url ? (
            <>
              <video
                ref={videoRef}
                key={selected.id}
                src={playback.url}
                playsInline
                preload="metadata"
                {...videoHandlers}
                onClick={onTogglePlay}
                onError={() => playback.fail(selected.id, "This preview couldn’t play.")}
                className="size-full cursor-pointer bg-[var(--studio-stage)] object-contain"
                aria-label={`Version ${version}`}
              />
              <AnimatePresence>
                {!playing && (
                  <motion.span
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 1.08 }}
                    transition={{ duration: 0.18 }}
                    className="pointer-events-none absolute grid size-16 place-items-center rounded-full bg-black/45 backdrop-blur-sm"
                    aria-hidden="true"
                  >
                    <Play size={28} fill="currentColor" strokeWidth={0} className="translate-x-0.5" />
                  </motion.span>
                )}
              </AnimatePresence>
            </>
          ) : playback.error ? (
            <div className="px-5 text-center text-[0.8125rem] text-white/60">
              <p role="alert">{playback.error}</p>
              <button type="button" className="mt-3 rounded-full border border-white/20 bg-white/10 px-4 py-2 text-[0.8125rem] font-medium text-white hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--studio-stage)]" onClick={playback.retry}>Retry preview</button>
            </div>
          ) : (
            <p className="flex items-center gap-2 text-[0.8125rem] text-white/60"><Loader2 size={14} className="animate-spin" aria-hidden="true" />Loading version {version}…</p>
          ))}
        </motion.div>
        {admin && selected && !submitting && <LogButton key={selected.id} jobId={selected.id} />}
      </div>
    </div>
  );
}

/** Admins only: opens the Boat worker's log of this edit, saved in Firebase Storage (updated every 30 s while it runs). */
function LogButton({ jobId }: { jobId: string }) {
  const [problem, setProblem] = useState<string>();
  const open = () => {
    // Opened before the request so the browser does not treat it as a pop-up.
    const tab = window.open("", "_blank");
    api<{ url: string }>(`/api/admin/jobs/${encodeURIComponent(jobId)}/log`).then(({ url }) => {
      if (tab) tab.location.href = url;
      else window.location.href = url;
    }, (error: unknown) => {
      tab?.close();
      setProblem(message(error));
    });
  };
  return (
    <div className="absolute right-2 top-2 flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={open}
        className="flex items-center gap-1.5 rounded-full bg-black/45 px-2.5 py-1 text-[0.75rem] font-medium text-white/85 backdrop-blur-sm hover:bg-black/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <FileText size={12} aria-hidden="true" />View log
      </button>
      {problem && <p role="alert" className="max-w-48 rounded-md bg-black/60 px-2 py-1 text-right text-[0.6875rem] text-white/80">{problem}</p>}
    </div>
  );
}

function Empty({ hasFootage }: { hasFootage: boolean }) {
  return (
    <div className="px-6 text-center">
      <span className="mx-auto grid size-11 place-items-center rounded-full bg-white/[0.06] ring-1 ring-white/10">
        <Clapperboard size={20} strokeWidth={1.5} className="text-white/70" aria-hidden="true" />
      </span>
      <p className="mt-4 text-[0.9375rem] font-semibold">{hasFootage ? "Ready when you are" : "Start with your footage"}</p>
      <p className="mt-1 text-[0.8125rem] leading-relaxed text-white/60">
        {hasFootage
          ? "Describe the video in AI edit and start the edit. Each version plays here."
          : "Add your clips, B-roll and a style reference link in Media. Then describe the video in AI edit."}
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
    <div className="relative size-full">
      <AnimatePresence>
        {frame && (
          <motion.figure
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.3, ease }}
            className="absolute inset-0"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={frame.url}
              alt={frame.preview === "styled" ? "Frame from the edit with styled captions" : "Frame from the uploaded footage"}
              className="size-full object-contain opacity-60"
              onError={() => setFrame((current) => current?.url === frame.url ? undefined : current)}
            />
            <figcaption className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-black/60 px-2 py-1 text-[0.6875rem] text-white backdrop-blur-sm">
              <span className="size-1.5 animate-pulse rounded-full bg-[var(--studio-live)]" aria-hidden="true" />
              Live · {frame.preview === "styled" ? "caption styling" : "source footage"}
            </figcaption>
          </motion.figure>
        )}
      </AnimatePresence>
      <div className={cn("absolute inset-x-0 bottom-0 p-4", frame ? "bg-gradient-to-t from-[var(--studio-stage)] via-[var(--studio-stage)]/85 to-transparent pt-16" : "top-0 flex items-center")}>
        <Progress job={job} version={version} />
      </div>
    </div>
  );
}

function Progress({ job, version }: { job: JobRecord; version: number }) {
  const current = steps.findIndex((step) => step.status === job.event.status);
  return (
    <div className="w-full" aria-live="polite">
      <p className="flex items-baseline justify-between gap-3">
        <span className="text-[0.9375rem] font-semibold">
          {job.event.status === "queued" ? "Starting edit" : "Editing"}
          <span className="ml-1.5 text-[0.8125rem] font-normal text-white/60">Version {version}</span>
        </span>
        <span className="text-[0.8125rem] font-semibold tabular-nums text-[var(--studio-live)]">{job.event.progress}%</span>
      </p>
      <span className="mt-2.5 block h-1 overflow-hidden rounded-full bg-white/10">
        <motion.span
          className="block h-full rounded-full bg-[var(--studio-live)]"
          initial={false}
          animate={{ width: `${Math.max(3, job.event.progress)}%` }}
          transition={{ duration: 0.5, ease }}
        />
      </span>
      <ol className="mt-4 flex flex-col gap-2">
        {steps.map((step, index) => {
          const state = job.event.status === "queued" ? "next" : index < current ? "done" : index === current ? "now" : "next";
          return (
            <li key={step.status} className={cn("flex items-center gap-2.5 text-[0.8125rem] leading-snug", state === "next" ? "text-white/35" : state === "now" ? "text-white" : "text-white/60")}>
              <span className={cn(
                "grid size-4 shrink-0 place-items-center rounded-full border transition-colors",
                state === "done" && "border-aurora bg-aurora text-white",
                state === "now" && "border-[var(--studio-live)] bg-[var(--studio-live)]/20",
                state === "next" && "border-white/15",
              )}>
                {state === "done" && <Check size={10} strokeWidth={3.5} />}
                {state === "now" && <span className="size-1.5 animate-pulse rounded-full bg-[var(--studio-live)]" />}
              </span>
              {step.label}
            </li>
          );
        })}
      </ol>
      {job.event.status === "queued" && <p className="mt-3 text-[0.8125rem] text-white/60">Waiting for an editing machine to start.</p>}
    </div>
  );
}
