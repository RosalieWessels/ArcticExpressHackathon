"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { ArrowRight, Pause, Play } from "lucide-react";
import { cn } from "@/lib/utils";

function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Plays a muted video only while it is on screen. Reduced motion: no autoplay, the poster shows until played. */
export function useVisiblePlayback(video: RefObject<HTMLVideoElement | null>) {
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState({ current: 0, duration: 0 });
  const userPaused = useRef(false);

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onTime = () => setTime({ current: element.currentTime, duration: element.duration || 0 });
    element.addEventListener("play", onPlay);
    element.addEventListener("pause", onPause);
    element.addEventListener("timeupdate", onTime);
    element.addEventListener("loadedmetadata", onTime);
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && !reduceMotion && !userPaused.current) void element.play().catch(() => undefined);
      if (!entry.isIntersecting) element.pause();
    }, { threshold: 0.25 });
    observer.observe(element);
    return () => {
      observer.disconnect();
      element.removeEventListener("play", onPlay);
      element.removeEventListener("pause", onPause);
      element.removeEventListener("timeupdate", onTime);
      element.removeEventListener("loadedmetadata", onTime);
    };
  }, [video]);

  const toggle = () => {
    const element = video.current;
    if (!element) return;
    userPaused.current = !element.paused;
    if (element.paused) void element.play().catch(() => undefined);
    else element.pause();
  };

  return { playing, time, toggle };
}

/** Keeps a second video playing, pausing and seeking in step with the lead video. */
export function useFollower(lead: RefObject<HTMLVideoElement | null>, follow: RefObject<HTMLVideoElement | null>) {
  useEffect(() => {
    const a = lead.current;
    const b = follow.current;
    if (!a || !b) return;
    const sync = () => {
      if (a.paused) b.pause();
      else if (b.paused) void b.play().catch(() => undefined);
      if (Math.abs(b.currentTime - a.currentTime) > 0.15) b.currentTime = a.currentTime;
    };
    const events = ["play", "pause", "seeked", "timeupdate"] as const;
    events.forEach((event) => a.addEventListener(event, sync));
    return () => events.forEach((event) => a.removeEventListener(event, sync));
  }, [lead, follow]);
}

function Controls({ playing, time, toggle, tone, label }: {
  playing: boolean; time: { current: number; duration: number }; toggle: () => void; tone: "dark" | "light"; label: string;
}) {
  const dark = tone === "dark";
  return (
    <div className="flex w-full max-w-[24rem] items-center gap-3 px-1">
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? `Pause ${label}` : `Play ${label}`}
        className={cn(
          "grid size-8 shrink-0 place-items-center rounded-full transition-colors",
          dark ? "bg-white/90 text-ink hover:bg-white" : "bg-ink text-white hover:bg-[#3a3128]",
        )}
      >
        {playing ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" className="translate-x-px" />}
      </button>
      <span className={cn("h-1 flex-1 overflow-hidden rounded-full", dark ? "bg-white/20" : "bg-ink/15")}>
        <span
          className={cn("block h-full rounded-full", dark ? "bg-white" : "bg-ink")}
          style={{ width: `${time.duration ? (time.current / time.duration) * 100 : 0}%` }}
        />
      </span>
      <span className={cn("font-mono text-xs tabular-nums", dark ? "text-white/75" : "text-muted-foreground")}>
        {clock(time.current)} / {clock(time.duration)}
      </span>
    </div>
  );
}

const phone = "relative min-h-0 flex-1 overflow-hidden rounded-[16px] bg-night [aspect-ratio:9/16]";

/** Single vertical reel with controls. */
export function ReelPlayer({ src, poster, label, tone = "dark", className }: {
  src: string; poster: string; label: string; tone?: "dark" | "light"; className?: string;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const playback = useVisiblePlayback(video);
  return (
    <div className={cn("flex h-full flex-col items-center gap-4", className)}>
      <div className={cn(phone, "rounded-[24px]", tone === "dark" ? "ring-1 ring-white/15" : "shadow-[0_30px_70px_-25px_rgb(23_34_63/0.55)] ring-1 ring-ink/10")}>
        <video ref={video} className="size-full object-cover" src={src} poster={poster} muted loop playsInline preload="metadata" aria-label={label} />
      </div>
      <Controls {...playback} tone={tone} label="the reel" />
    </div>
  );
}

/** Raw take and edited version side by side, playing in sync. */
export function ComparePlayer({ tone = "dark" }: { tone?: "dark" | "light" }) {
  const light = tone === "light";
  const raw = useRef<HTMLVideoElement>(null);
  const edited = useRef<HTMLVideoElement>(null);
  const playback = useVisiblePlayback(edited);
  useFollower(edited, raw);

  return (
    <div className="flex h-full flex-col items-center gap-4">
      <div className="flex min-h-0 w-full flex-1 items-stretch justify-center gap-3 sm:gap-4">
        <figure className="flex min-h-0 flex-col items-center gap-2">
          <figcaption className={cn("text-xs", light ? "text-muted-foreground" : "text-white/70")}>Raw take</figcaption>
          <div className={cn(phone, light ? "shadow-[0_18px_40px_-24px_rgb(29_25_21/0.5)] ring-1 ring-ink/10" : "ring-1 ring-white/10")}>
            <video ref={raw} className="size-full object-cover" src="/media/raw-10s.mp4" poster="/media/raw-2.jpg" muted loop playsInline preload="metadata"
              aria-label="The raw take: the speaker talking to camera, wide framing, no captions." />
          </div>
        </figure>
        <div className={cn("hidden items-center pt-6 sm:flex", light ? "text-ink/35" : "text-white/55")} aria-hidden="true"><ArrowRight size={18} /></div>
        <figure className="flex min-h-0 flex-col items-center gap-2">
          <figcaption className={cn("text-xs font-medium", light ? "text-ink" : "text-white")}>Version 1</figcaption>
          <div className={cn(phone, light ? "shadow-[0_24px_50px_-22px_rgb(29_25_21/0.6)] ring-1 ring-gilt/50" : "ring-1 ring-white/30 shadow-[0_20px_50px_-20px_rgb(29_25_21/0.6)]")}>
            <video ref={edited} className="size-full object-cover" src="/media/edited-10s.mp4" poster="/media/edited-1-2.jpg" muted loop playsInline preload="metadata"
              aria-label="Version 1, the edited reel: tighter framing, large captions and app logos appearing around the speaker." />
          </div>
        </figure>
      </div>
      <Controls {...playback} tone={tone} label="both videos" />
    </div>
  );
}
