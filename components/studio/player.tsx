"use client";

import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from "react";
import { Maximize, Pause, Play, Volume2, VolumeX } from "lucide-react";
import { api, mediaUrl, message } from "@/components/api";
import { cn } from "@/lib/utils";

/** m:ss, for the playback row. */
export const timecode = (seconds: number) => {
  const s = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** The signed URL of a finished version, loaded when it is selected. */
export function usePlaybackUrl(completedId?: string) {
  const [playback, setPlayback] = useState<{ jobId: string; url?: string; error?: string }>();
  const [retry, setRetry] = useState(0);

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

  const current = playback?.jobId === completedId ? playback : undefined;
  return {
    url: current?.error ? undefined : current?.url,
    error: current?.error,
    retry: useCallback(() => setRetry((count) => count + 1), []),
    /** The URL loaded but the browser couldn't play it. */
    fail: useCallback((jobId: string, error: string) => setPlayback({ jobId, error }), []),
  };
}

export interface PlayerState {
  currentTime: number;
  /** NaN until the video's metadata loads. */
  duration: number;
  playing: boolean;
  muted: boolean;
  volume: number;
}

/**
 * One <video> element's state for the playback row and the timeline. The video stays the source of truth: the time
 * follows it with requestAnimationFrame while it plays, and mute and volume are written to it, so they survive switching
 * versions (a new element picks them up when its metadata loads).
 */
export function usePlayer() {
  const ref = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<PlayerState>({ currentTime: 0, duration: Number.NaN, playing: false, muted: false, volume: 1 });
  const prefs = useRef({ muted: false, volume: 1 });

  useEffect(() => {
    if (!state.playing) return;
    let frame = 0;
    const tick = () => {
      const video = ref.current;
      if (video) setState((current) => (current.currentTime === video.currentTime ? current : { ...current, currentTime: video.currentTime }));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [state.playing]);

  const sync = useCallback((event: SyntheticEvent<HTMLVideoElement>) => {
    const video = event.currentTarget;
    setState({
      currentTime: video.currentTime,
      duration: video.duration,
      playing: !video.paused && !video.ended,
      muted: video.muted,
      volume: video.volume,
    });
  }, []);

  const handlers = {
    onLoadedMetadata: (event: SyntheticEvent<HTMLVideoElement>) => {
      const video = event.currentTarget;
      video.muted = prefs.current.muted;
      video.volume = prefs.current.volume;
      sync(event);
    },
    onDurationChange: sync,
    onTimeUpdate: sync,
    onSeeked: sync,
    onPlay: sync,
    onPause: sync,
    onEnded: sync,
    onVolumeChange: (event: SyntheticEvent<HTMLVideoElement>) => {
      prefs.current = { muted: event.currentTarget.muted, volume: event.currentTarget.volume };
      sync(event);
    },
    onEmptied: () => setState((current) => ({ ...current, currentTime: 0, duration: Number.NaN, playing: false })),
  };

  const toggle = useCallback(() => {
    const video = ref.current;
    if (!video) return;
    if (video.paused || video.ended) void video.play().catch(() => undefined);
    else video.pause();
  }, []);

  /** Pauses and shows this moment. Without a video it only moves the playhead. */
  const seek = useCallback((seconds: number) => {
    const video = ref.current;
    if (!video) return setState((current) => ({ ...current, currentTime: Math.max(0, seconds) }));
    video.pause();
    const end = Number.isFinite(video.duration) ? video.duration : seconds;
    video.currentTime = Math.min(Math.max(0, seconds), end);
    setState((current) => ({ ...current, currentTime: video.currentTime, playing: false }));
  }, []);

  const setMuted = useCallback((muted: boolean) => {
    prefs.current = { ...prefs.current, muted };
    if (ref.current) ref.current.muted = muted;
    setState((current) => ({ ...current, muted }));
  }, []);

  const setVolume = useCallback((volume: number) => {
    prefs.current = { muted: volume === 0, volume };
    if (ref.current) {
      ref.current.volume = volume;
      ref.current.muted = volume === 0;
    }
    setState((current) => ({ ...current, volume, muted: volume === 0 }));
  }, []);

  const fullscreen = useCallback(() => {
    const video = ref.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (!video) return;
    if (video.requestFullscreen) void video.requestFullscreen().catch(() => video.webkitEnterFullscreen?.());
    else video.webkitEnterFullscreen?.();
  }, []);

  /** Back to the start state when a different version (or none) is shown. */
  const reset = useCallback(() => setState((current) => ({ ...current, currentTime: 0, duration: Number.NaN, playing: false })), []);

  return { ref, state, handlers, toggle, seek, setMuted, setVolume, fullscreen, reset };
}

/** Timecode, play or pause, fullscreen and mute, under the preview. */
export function PlaybackBar({ ready, currentTime, duration, playing, muted, onToggle, onFullscreen, onToggleMute }: {
  /** A finished version is loaded and can play. */
  ready: boolean;
  currentTime: number;
  duration: number;
  playing: boolean;
  muted: boolean;
  onToggle: () => void;
  onFullscreen: () => void;
  onToggleMute: () => void;
}) {
  const iconButton = "grid size-10 place-items-center rounded-full text-[var(--studio-text)] transition-colors hover:bg-[var(--studio-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:text-[var(--studio-faint)] disabled:hover:bg-transparent";
  return (
    <div className="grid h-11 grid-cols-[1fr_auto_1fr] items-center px-3 sm:px-4">
      <p className="text-[0.8125rem] tabular-nums">
        <span className={ready ? "text-[var(--studio-text)]" : "text-[var(--studio-faint)]"}>{timecode(currentTime)}</span>
        <span className="text-[var(--studio-muted)]"> / {timecode(duration)}</span>
      </p>
      <button type="button" onClick={onToggle} disabled={!ready} aria-label={playing ? "Pause" : "Play"} className={cn(iconButton, "size-11")}>
        {playing
          ? <Pause size={26} fill="currentColor" strokeWidth={0} aria-hidden="true" />
          : <Play size={26} fill="currentColor" strokeWidth={0} aria-hidden="true" className="translate-x-px" />}
      </button>
      <div className="flex items-center justify-end gap-0.5">
        <button type="button" onClick={onFullscreen} disabled={!ready} aria-label="Full screen" title="Full screen" className={iconButton}>
          <Maximize size={20} strokeWidth={1.75} aria-hidden="true" />
        </button>
        <button type="button" onClick={onToggleMute} disabled={!ready} aria-label={muted ? "Unmute" : "Mute"} aria-pressed={muted} title={muted ? "Unmute" : "Mute"} className={iconButton}>
          {muted ? <VolumeX size={20} strokeWidth={1.75} aria-hidden="true" /> : <Volume2 size={20} strokeWidth={1.75} aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
}
