"use client";

/**
 * Client-side media extraction for the studio timeline: a filmstrip of frames and a waveform of peaks,
 * both taken from the selected version's signed URL and cached per URL for the life of the tab.
 *
 * Both are best effort. A URL without CORS headers taints the canvas (no frames) and blocks fetch (no
 * waveform); a file without an audio track fails to decode. Every failure ends in a `failed` status the
 * timeline draws as a plain bar. Nothing here throws into React.
 */

import { useCallback, useEffect, useSyncExternalStore } from "react";

type Status = "idle" | "loading" | "ready" | "failed";

export interface FilmstripState {
  status: Status;
  /** Object URLs of evenly spaced frames; frame i sits at (i + 0.5) / frames.length of the video. Holes are frames not decoded yet. */
  frames: (string | undefined)[];
}

export interface WaveformState {
  status: Status;
  /** Normalised peaks (0..1), evenly spaced over `duration`. */
  peaks: number[];
  /** Seconds of decoded audio the peaks cover. */
  duration: number;
}

const IDLE_STRIP: FilmstripState = { status: "idle", frames: [] };
const IDLE_WAVE: WaveformState = { status: "idle", peaks: [], duration: 0 };

/** Small external store per URL, read through useSyncExternalStore so frames appear as they arrive. */
function createCache<T>(idle: T, limit: number, dispose?: (state: T) => void) {
  const states = new Map<string, T>();
  const listeners = new Map<string, Set<() => void>>();
  const watched = (key: string) => (listeners.get(key)?.size ?? 0) > 0;
  return {
    get: (key: string) => states.get(key) ?? idle,
    has: (key: string) => states.has(key),
    create(key: string, state: T) {
      states.set(key, state);
      // Evict the oldest entries nobody is watching, so signed URLs from old versions don't pile up.
      for (const [old, value] of states) {
        if (states.size <= limit) break;
        if (old !== key && !watched(old)) {
          states.delete(old);
          dispose?.(value);
        }
      }
    },
    set(key: string, state: T) {
      if (!states.has(key)) return;
      states.set(key, state);
      for (const listener of listeners.get(key) ?? []) listener();
    },
    subscribe(key: string, listener: () => void) {
      let set = listeners.get(key);
      if (!set) listeners.set(key, (set = new Set()));
      set.add(listener);
      return () => {
        set.delete(listener);
        if (!set.size) listeners.delete(key);
      };
    },
  };
}

const strips = createCache<FilmstripState>(IDLE_STRIP, 8, (state) => {
  for (const frame of state.frames) if (frame) URL.revokeObjectURL(frame);
});
const waves = createCache<WaveformState>(IDLE_WAVE, 8);

/** Resolve on `event`, reject on error or after `ms`. */
function once(target: HTMLVideoElement, event: "loadedmetadata" | "seeked" | "loadeddata", ms: number) {
  return new Promise<void>((resolve, reject) => {
    const done = (fn: () => void) => () => {
      clearTimeout(timer);
      target.removeEventListener(event, ok);
      target.removeEventListener("error", fail);
      fn();
    };
    const ok = done(resolve);
    const fail = done(() => reject(new Error("decode")));
    const timer = setTimeout(done(() => reject(new Error("timeout"))), ms);
    target.addEventListener(event, ok);
    target.addEventListener("error", fail);
  });
}

function toBlob(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    // A tainted canvas (no CORS on the video) throws a SecurityError here.
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("empty"))), "image/jpeg", 0.7);
  });
}

const MAX_FRAMES = 24;
const FRAME_HEIGHT = 96;

async function extractFilmstrip(url: string) {
  const video = document.createElement("video");
  video.crossOrigin = "anonymous";
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  let frames: (string | undefined)[] = [];
  try {
    video.src = url;
    await once(video, "loadedmetadata", 20000);
    const duration = video.duration;
    if (!Number.isFinite(duration) || duration <= 0 || !video.videoWidth) throw new Error("no video");
    const count = Math.max(6, Math.min(MAX_FRAMES, Math.ceil(duration * 1.2)));
    frames = new Array<string | undefined>(count).fill(undefined);
    strips.set(url, { status: "loading", frames });

    const canvas = document.createElement("canvas");
    canvas.height = FRAME_HEIGHT;
    canvas.width = Math.max(24, Math.round((FRAME_HEIGHT * video.videoWidth) / video.videoHeight));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("no canvas");

    // Seek forward in order: sequential seeks are the cheapest for the decoder, and the timeline fills
    // holes with the nearest decoded frame, so the strip looks complete early.
    for (let index = 0; index < count; index += 1) {
      video.currentTime = Math.min(duration - 0.05, ((index + 0.5) / count) * duration);
      await once(video, "seeked", 10000);
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const blob = await toBlob(canvas);
      frames = frames.slice();
      frames[index] = URL.createObjectURL(blob);
      strips.set(url, { status: "loading", frames });
    }
    strips.set(url, { status: "ready", frames });
  } catch {
    // Keep whatever decoded before the failure; with nothing decoded the timeline draws its fallback bar.
    strips.set(url, frames.some(Boolean) ? { status: "ready", frames } : { status: "failed", frames: [] });
  } finally {
    video.removeAttribute("src");
    video.load();
  }
}

/** Peaks per second of audio, and the overall cap. */
const PEAKS_PER_SECOND = 8;
const MAX_PEAKS = 2000;
/** Don't download more than this just to draw a waveform. */
const MAX_AUDIO_BYTES = 150 * 1024 * 1024;

function decodingContext(): BaseAudioContext {
  // A low sample rate keeps the decoded buffer small; older Safari only accepts 22050 Hz and up.
  try {
    return new OfflineAudioContext(1, 1, 8000);
  } catch {
    return new OfflineAudioContext(1, 1, 44100);
  }
}

async function extractWaveform(url: string) {
  try {
    if (typeof OfflineAudioContext === "undefined") throw new Error("no web audio");
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const size = Number(response.headers.get("content-length"));
    if (size > MAX_AUDIO_BYTES) throw new Error("too large");
    const audio = await decodingContext().decodeAudioData(await response.arrayBuffer());
    const count = Math.max(1, Math.min(MAX_PEAKS, Math.ceil(audio.duration * PEAKS_PER_SECOND)));
    const channels = Array.from({ length: audio.numberOfChannels }, (_, index) => audio.getChannelData(index));
    const bucket = audio.length / count;
    const peaks = new Array<number>(count).fill(0);
    let loudest = 0;
    for (let index = 0; index < count; index += 1) {
      const from = Math.floor(index * bucket);
      const to = Math.min(audio.length, Math.floor((index + 1) * bucket));
      let peak = 0;
      for (const data of channels) {
        for (let sample = from; sample < to; sample += 1) {
          const value = Math.abs(data[sample]);
          if (value > peak) peak = value;
        }
      }
      peaks[index] = peak;
      if (peak > loudest) loudest = peak;
    }
    const scale = loudest > 0.01 ? 1 / loudest : 0;
    waves.set(url, { status: "ready", peaks: peaks.map((peak) => Math.pow(peak * scale, 0.8)), duration: audio.duration });
  } catch {
    waves.set(url, { status: "failed", peaks: [], duration: 0 });
  }
}

function start<T>(cache: ReturnType<typeof createCache<T>>, url: string, loading: T, run: (url: string) => Promise<void>) {
  if (cache.has(url)) return;
  cache.create(url, loading);
  void run(url);
}

const noop = () => () => {};

/** Frames of the video at `url`, filling in progressively. Idle without a URL. */
export function useFilmstrip(url?: string): FilmstripState {
  useEffect(() => {
    if (url) start(strips, url, { status: "loading", frames: [] }, extractFilmstrip);
  }, [url]);
  const subscribe = useCallback((listener: () => void) => (url ? strips.subscribe(url, listener) : noop()), [url]);
  return useSyncExternalStore(
    subscribe,
    () => (url ? strips.get(url) : IDLE_STRIP),
    () => IDLE_STRIP,
  );
}

/** Waveform peaks of the audio in the file at `url`. Idle without a URL. */
export function useWaveform(url?: string): WaveformState {
  useEffect(() => {
    if (url) start(waves, url, { status: "loading", peaks: [], duration: 0 }, extractWaveform);
  }, [url]);
  const subscribe = useCallback((listener: () => void) => (url ? waves.subscribe(url, listener) : noop()), [url]);
  return useSyncExternalStore(
    subscribe,
    () => (url ? waves.get(url) : IDLE_WAVE),
    () => IDLE_WAVE,
  );
}
