"use client";

/**
 * The studio timeline, in the style of Instagram's Edits: a fixed ink playhead at the centre of the track
 * area, with the ruler and tracks sliding under it so `currentTime` always sits beneath the line.
 *
 * Scrub by dragging the tracks, by horizontal wheel or trackpad scroll, or by tapping the ruler. Zoom with
 * ctrl/⌘ + wheel, a trackpad pinch, a two-finger touch pinch, or the −/+ buttons. The playhead itself is the
 * keyboard slider, so the bars and markers inside the track area stay reachable as their own buttons.
 *
 * Studio (the shell) renders <Timeline {...props} />. The exported types below are the contract the shell is
 * built against: keep them stable.
 */

import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { AudioLines, Captions, Eye, Film, Minus, Music, Plus, Type, Volume2, VolumeX, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useFilmstrip, useWaveform, type FilmstripState, type WaveformState } from "./timeline-media";

/** A source clip on the timeline before a finished version exists. */
export interface TimelineClip {
  id: string;
  label: string;
  /** Seconds. Unknown durations are drawn at 3 s. */
  duration?: number;
  /** A data URL frame captured at upload, if the browser could decode the file. */
  thumb?: string;
  kind: "clip" | "broll";
}

/** A labelled layer the selected version rendered, drawn as its own track under the video track. */
export interface TimelineLayer {
  id: "captions" | "broll" | "audio" | "music" | "text";
  label: string;
  /** Short detail shown inside the bar, e.g. "Active word · pill". */
  detail?: string;
  /** Seconds on the output timeline; omitted means the whole video. */
  start?: number;
  end?: number;
}

/** A point on the timeline, e.g. a roast line's timestamp. */
export interface TimelineMarker {
  id: string;
  at: number;
  label: string;
}

export interface TimelineProps {
  /** Signed URL of the selected finished version. The filmstrip (and waveform when decodable) come from it. */
  videoUrl?: string;
  /** Seconds: the version's duration, or the sum of the source clips when no version is selected. */
  duration: number;
  /** The player's current time in seconds. */
  currentTime: number;
  playing: boolean;
  /** Called continuously while the creator scrubs, and on tap. The shell pauses and seeks the player. */
  onSeek: (seconds: number) => void;
  /** Source clips, shown on the video track when there is no finished version (main clips) and on an overlay track (B-roll). */
  clips: TimelineClip[];
  /** Layers of the finished version: captions, B-roll cutaways, original audio, music. */
  layers: TimelineLayer[];
  markers?: TimelineMarker[];
  onMarker?: (marker: TimelineMarker) => void;
  /** The original audio is muted in the preview. */
  muted: boolean;
  onToggleMute: () => void;
  /** The "+" at the end of the video track. Opens the media sheet. */
  onAddMedia: () => void;
  /** A track the creator tapped, to open its tool (e.g. "captions" opens the caption tool). */
  selectedId?: string;
  onSelect?: (id: string | undefined) => void;
}

/* ------------------------------------------------------------------------------------------------ */
/* Layout and look                                                                                   */
/* ------------------------------------------------------------------------------------------------ */

const PAD_Y = 8;
const GAP = 6;
const RULER_H = 22;
const VIDEO_H = 56;
const BROLL_H = 36;
const LAYER_H = 28;
/** Width of one filmstrip tile. */
const TILE_W = 40;
/** Clips on one track are separated by this gap, taken from the end of each clip so times stay exact. */
const CLIP_GAP = 2;
/** Seconds a clip without a known duration takes up. */
const UNKNOWN_DURATION = 3;
const MIN_PPS = 20;
const MAX_PPS = 240;
const ADD_SIZE = 32;
/** Colours come from the studio tokens in app/styles/studio.css (Atelier light theme). */
const SELECT = "var(--studio-select)";
const MARKER = "var(--track-marker)";

const layerLook: Record<TimelineLayer["id"], { icon: LucideIcon; background: string; wave?: string }> = {
  captions: { icon: Captions, background: "var(--track-captions)" },
  text: { icon: Type, background: "var(--track-text)" },
  broll: { icon: Film, background: "var(--track-broll)" },
  audio: { icon: AudioLines, background: "var(--track-audio)", wave: "var(--track-audio-wave)" },
  music: { icon: Music, background: "var(--track-music)", wave: "var(--track-music-wave)" },
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const clipSeconds = (clip: TimelineClip) => (clip.duration && clip.duration > 0 ? clip.duration : UNKNOWN_DURATION);

/** "0:03" */
function formatTime(seconds: number) {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** Ruler labels: "0s", "2s", … then "1:00" from a minute on. */
function rulerLabel(seconds: number) {
  if (seconds < 60) return `${Number.isInteger(seconds) ? seconds : seconds.toFixed(1)}s`;
  return formatTime(seconds);
}

const LABEL_STEPS = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];

/* ------------------------------------------------------------------------------------------------ */
/* Small hooks                                                                                       */
/* ------------------------------------------------------------------------------------------------ */

/**
 * The shell rebuilds `clips`, `layers` and `markers` on every render (it re-renders each animation frame while
 * playing). Keep the previous array while its items are shallowly equal, so the memoised tracks below don't
 * re-render with the playhead.
 */
function useStableList<T extends object>(list: T[]): T[] {
  const ref = useRef(list);
  const previous = ref.current;
  if (previous !== list) {
    const same = previous.length === list.length && previous.every((item, index) => {
      const next = list[index] as Record<string, unknown>;
      const prev = item as Record<string, unknown>;
      const keys = Object.keys(next);
      return keys.length === Object.keys(prev).length && keys.every((key) => Object.is(prev[key], next[key]));
    });
    if (!same) ref.current = list;
  }
  return ref.current;
}

const reducedMotionQuery = "(prefers-reduced-motion: reduce)";
function subscribeReducedMotion(listener: () => void) {
  const media = window.matchMedia(reducedMotionQuery);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}
function useReducedMotion() {
  return useSyncExternalStore(subscribeReducedMotion, () => window.matchMedia(reducedMotionQuery).matches, () => false);
}

/* ------------------------------------------------------------------------------------------------ */
/* Pieces                                                                                            */
/* ------------------------------------------------------------------------------------------------ */

/** The cobalt selection outline with thick bracket handles at both ends. Visual only: no trimming yet. */
function SelectionFrame() {
  const handle = "absolute inset-y-0 flex w-[10px] items-center justify-center";
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 z-[2] rounded-[6px]" style={{ boxShadow: `inset 0 0 0 2px ${SELECT}` }}>
      <span className={cn(handle, "left-0 rounded-l-[6px]")} style={{ background: SELECT }}>
        <span className="h-3.5 w-[2px] rounded-full bg-white/90" />
      </span>
      <span className={cn(handle, "right-0 rounded-r-[6px]")} style={{ background: SELECT }}>
        <span className="h-3.5 w-[2px] rounded-full bg-white/90" />
      </span>
    </span>
  );
}

/** Light bar with a faint film icon, for footage we can't show frames of. */
function FilmFallback({ loading }: { loading?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "absolute inset-0 flex items-center bg-gradient-to-b from-[var(--studio-raised)] to-[var(--studio-raised-hover)] pl-3",
        loading && "motion-safe:animate-pulse",
      )}
    >
      <Film className="size-4 text-[var(--studio-faint)]" strokeWidth={1.75} />
    </span>
  );
}

/** Frames of the version tiled across the whole clip. Holes (frames not decoded yet) borrow the nearest decoded frame. */
const Filmstrip = memo(function Filmstrip({ strip, width }: { strip: FilmstripState; width: number }) {
  const tiles = useMemo(() => {
    const frames = strip.frames;
    if (!frames.some(Boolean) || width <= 0) return [];
    const nearest = frames.map((_, index) => {
      for (let offset = 0; offset < frames.length; offset += 1) {
        const before = frames[index - offset];
        if (before) return before;
        const after = frames[index + offset];
        if (after) return after;
      }
      return undefined;
    });
    const tileWidth = Math.max(TILE_W, width / 600);
    const count = Math.ceil(width / tileWidth);
    return Array.from({ length: count }, (_, index) => {
      const frame = Math.min(frames.length - 1, Math.floor((((index + 0.5) * tileWidth) / width) * frames.length));
      return { key: index, left: index * tileWidth, width: tileWidth, src: nearest[frame] };
    });
  }, [strip.frames, width]);

  if (!tiles.length) return <FilmFallback loading={strip.status === "loading" || strip.status === "idle"} />;
  return (
    <span aria-hidden className="absolute inset-0 bg-[var(--studio-raised)]">
      {tiles.map((tile) => (
        <span
          key={tile.key}
          className="absolute inset-y-0 bg-cover bg-center"
          style={{ left: tile.left, width: tile.width + 0.5, backgroundImage: tile.src ? `url("${tile.src}")` : undefined }}
        />
      ))}
    </span>
  );
});

/** Peaks as centred vertical bars, stretched over `width` pixels. */
const Waveform = memo(function Waveform({ peaks, left, width, fill }: { peaks: number[]; left: number; width: number; fill: string }) {
  const path = useMemo(
    () => peaks
      .map((peak, index) => {
        const height = Math.max(6, peak * 84);
        return `M${index + 0.2} ${(50 - height / 2).toFixed(1)}h0.6v${height.toFixed(1)}h-0.6z`;
      })
      .join(""),
    [peaks],
  );
  return (
    <svg
      aria-hidden
      className="pointer-events-none absolute inset-y-0.5 h-[calc(100%-4px)]"
      style={{ left, width }}
      viewBox={`0 0 ${peaks.length} 100`}
      preserveAspectRatio="none"
    >
      <path d={path} fill={fill} fillOpacity={0.75} />
    </svg>
  );
});

/** Repeats a clip's upload thumbnail along the bar, or the film fallback without one. */
function ThumbFill({ thumb }: { thumb?: string }) {
  if (!thumb) return <FilmFallback />;
  return (
    <span
      aria-hidden
      className="absolute inset-0 bg-[var(--studio-raised)] bg-repeat-x"
      style={{ backgroundImage: `url("${thumb}")`, backgroundSize: "auto 100%" }}
    />
  );
}

function ClipPill({ children, chip }: { children: string; chip?: string }) {
  return (
    <span className="pointer-events-none absolute bottom-1 left-1.5 z-[1] flex max-w-[calc(100%-12px)] items-center gap-1 rounded-full bg-black/60 px-1.5 py-px text-[10px] leading-4 font-medium text-white">
      {chip && <span className="shrink-0 rounded-full bg-white/20 px-1 text-[9px] uppercase tracking-wide">{chip}</span>}
      <span className="truncate">{children}</span>
    </span>
  );
}

/* ------------------------------------------------------------------------------------------------ */
/* Ruler                                                                                             */
/* ------------------------------------------------------------------------------------------------ */

const Ruler = memo(function Ruler({
  span,
  pps,
  markers,
  onMarker,
}: {
  span: number;
  pps: number;
  markers: TimelineMarker[];
  onMarker: (marker: TimelineMarker) => void;
}) {
  const { labels, dots } = useMemo(() => {
    const step = LABEL_STEPS.find((candidate) => candidate * pps >= 52) ?? LABEL_STEPS[LABEL_STEPS.length - 1];
    const divisions = step * pps >= 120 ? 4 : 2;
    const labels: number[] = [];
    const dots: number[] = [];
    const end = Math.max(span, 0);
    for (let index = 0; index * step <= end + 1e-6; index += 1) {
      const at = index * step;
      labels.push(at);
      for (let minor = 1; minor < divisions; minor += 1) {
        const dot = at + (minor * step) / divisions;
        if (dot <= end) dots.push(dot);
      }
    }
    return { labels, dots };
  }, [span, pps]);

  return (
    <div data-ruler className="relative cursor-pointer" style={{ height: RULER_H, width: span * pps }}>
      {dots.map((at) => (
        <span key={`d${at}`} aria-hidden className="absolute top-1/2 size-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--studio-faint)]" style={{ left: at * pps }} />
      ))}
      {labels.map((at) => (
        <span
          key={`l${at}`}
          aria-hidden
          className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 text-[10px] leading-none font-medium text-[var(--studio-muted)] tabular-nums"
          style={{ left: at * pps }}
        >
          {rulerLabel(at)}
        </span>
      ))}
      {markers.map((marker) => (
        <button
          key={marker.id}
          type="button"
          data-select
          title={marker.label}
          aria-label={`${marker.label}, at ${formatTime(marker.at)}`}
          onClick={(event) => {
            event.stopPropagation();
            onMarker(marker);
          }}
          className="absolute bottom-0 z-[3] flex size-5 -translate-x-1/2 items-end justify-center pb-0.5 outline-none focus-visible:[&>span]:ring-2 focus-visible:[&>span]:ring-[var(--studio-select)]"
          style={{ left: clamp(marker.at, 0, span) * pps }}
        >
          <span className="block size-[9px] rotate-45 rounded-[2px] shadow-[0_0_0_1.5px_var(--studio-panel)]" style={{ background: MARKER }} />
        </button>
      ))}
    </div>
  );
});

/* ------------------------------------------------------------------------------------------------ */
/* Tracks                                                                                            */
/* ------------------------------------------------------------------------------------------------ */

const Tracks = memo(function Tracks({
  span,
  pps,
  videoUrl,
  strip,
  wave,
  mainClips,
  brollClips,
  layers,
  selectedId,
  select,
}: {
  span: number;
  pps: number;
  videoUrl?: string;
  strip: FilmstripState;
  wave: WaveformState;
  mainClips: TimelineClip[];
  brollClips: TimelineClip[];
  layers: TimelineLayer[];
  selectedId?: string;
  select: (id: string) => void;
}) {
  const bar = "absolute top-0 h-full overflow-hidden rounded-[6px] text-left outline-none focus-visible:ring-2 focus-visible:ring-[var(--studio-select)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--studio-panel)]";

  const sequence = (clips: TimelineClip[]) => {
    let at = 0;
    return clips.map((clip) => {
      const seconds = clipSeconds(clip);
      const item = { clip, left: at * pps, width: Math.max(4, seconds * pps - CLIP_GAP) };
      at += seconds;
      return item;
    });
  };

  return (
    <div className="flex flex-col" style={{ gap: GAP }}>
      {/* Main video track */}
      <div className="relative" style={{ height: VIDEO_H, width: span * pps }}>
        {videoUrl ? (
          <button
            type="button"
            data-select
            aria-label={`Video, ${formatTime(span)}`}
            aria-pressed={selectedId === "video"}
            onClick={(event) => {
              event.stopPropagation();
              select("video");
            }}
            className={bar}
            style={{ left: 0, width: Math.max(4, span * pps) }}
          >
            <Filmstrip strip={strip} width={span * pps} />
            {selectedId === "video" && <SelectionFrame />}
          </button>
        ) : (
          sequence(mainClips).map(({ clip, left, width }) => (
            <button
              key={clip.id}
              type="button"
              data-select
              aria-label={`Clip ${clip.label}, ${formatTime(clipSeconds(clip))}`}
              aria-pressed={selectedId === clip.id}
              onClick={(event) => {
                event.stopPropagation();
                select(clip.id);
              }}
              className={bar}
              style={{ left, width }}
            >
              <ThumbFill thumb={clip.thumb} />
              {width > 44 && <ClipPill>{clip.label}</ClipPill>}
              {selectedId === clip.id && <SelectionFrame />}
            </button>
          ))
        )}
      </div>

      {/* Overlay track. B-roll clips carry no positions yet, so they are laid end to end from 0. */}
      {brollClips.length > 0 && (
        <div className="relative" style={{ height: BROLL_H }}>
          {sequence(brollClips).map(({ clip, left, width }) => (
            <button
              key={clip.id}
              type="button"
              data-select
              aria-label={`B-roll ${clip.label}`}
              aria-pressed={selectedId === clip.id}
              onClick={(event) => {
                event.stopPropagation();
                select(clip.id);
              }}
              className={bar}
              style={{ left, width }}
            >
              <ThumbFill thumb={clip.thumb} />
              <span aria-hidden className="absolute inset-0 bg-[var(--track-broll)]/30" />
              {width > 40 && <ClipPill chip="B-roll">{clip.label}</ClipPill>}
              {selectedId === clip.id && <SelectionFrame />}
            </button>
          ))}
        </div>
      )}

      {/* Layer tracks of the finished version */}
      {layers.map((layer) => {
        const look = layerLook[layer.id] ?? layerLook.broll;
        const Icon = look.icon;
        const start = clamp(layer.start ?? 0, 0, Math.max(span, 0));
        const end = Math.max(start, layer.end ?? span);
        const width = Math.max(6, (end - start) * pps);
        const selected = selectedId === layer.id;
        const showWave = layer.id === "audio" && wave.status === "ready" && wave.peaks.length > 0;
        return (
          <div key={layer.id} className="relative" style={{ height: LAYER_H }}>
            <button
              type="button"
              data-select
              aria-label={layer.detail ? `${layer.label}, ${layer.detail}` : layer.label}
              aria-pressed={selected}
              onClick={(event) => {
                event.stopPropagation();
                select(layer.id);
              }}
              className={cn(bar, "flex items-center gap-1.5 text-[11px] leading-none font-medium text-white", selected ? "px-3.5" : "px-2")}
              style={{ left: start * pps, width, background: look.background }}
            >
              {showWave && <Waveform peaks={wave.peaks} left={-start * pps} width={wave.duration * pps} fill={look.wave ?? "var(--track-audio-wave)"} />}
              <Icon aria-hidden className="relative size-3.5 shrink-0" strokeWidth={2} />
              <span className="relative truncate">{layer.label}</span>
              {layer.detail && <span className="relative truncate font-normal text-white/70">{layer.detail}</span>}
              {selected && <SelectionFrame />}
            </button>
          </div>
        );
      })}
    </div>
  );
});

function AddButton({ onClick, style, className }: { onClick: () => void; style?: CSSProperties; className?: string }) {
  return (
    <button
      type="button"
      data-no-scrub
      aria-label="Add media"
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
      className={cn(
        "flex items-center justify-center rounded-[8px] bg-[var(--studio-text)] text-white shadow-[0_2px_8px_rgb(0_0_0/0.18)] transition-[transform,opacity] outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-[var(--studio-select)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--studio-panel)] active:scale-95",
        className,
      )}
      style={{ width: ADD_SIZE, height: ADD_SIZE, ...style }}
    >
      <Plus className="size-5" strokeWidth={2.5} />
    </button>
  );
}

/* ------------------------------------------------------------------------------------------------ */
/* Timeline                                                                                          */
/* ------------------------------------------------------------------------------------------------ */

export function Timeline(props: TimelineProps) {
  const { videoUrl, duration, currentTime, playing, muted, selectedId } = props;

  // Latest props for the stable callbacks below, so memoised children never see a new function.
  const latest = useRef(props);
  useLayoutEffect(() => {
    latest.current = props;
  });

  const clips = useStableList(props.clips);
  const layers = useStableList(props.layers);
  const markers = useStableList(props.markers ?? []);
  const mainClips = useMemo(() => clips.filter((clip) => clip.kind === "clip"), [clips]);
  const brollClips = useMemo(() => clips.filter((clip) => clip.kind === "broll"), [clips]);
  const mainSeconds = useMemo(() => mainClips.reduce((sum, clip) => sum + clipSeconds(clip), 0), [mainClips]);

  // Seconds the timeline spans and the player can seek within.
  const span = Math.max(0, videoUrl ? duration : Math.max(duration, mainSeconds));
  const empty = !videoUrl && span <= 0 && mainClips.length === 0;

  const strip = useFilmstrip(videoUrl);
  const wave = useWaveform(videoUrl && layers.some((layer) => layer.id === "audio") ? videoUrl : undefined);
  const reducedMotion = useReducedMotion();

  /* Size and zoom */
  const trackRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = trackRef.current;
    if (!element) return;
    setWidth(element.clientWidth);
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, [empty]);

  const [zoom, setZoom] = useState<number | null>(null);
  // Until the creator zooms, fit about 9 s across the visible width, never under 40 px a second.
  const pps = zoom ?? clamp(Math.max(40, width / 9), MIN_PPS, MAX_PPS);
  const [zooming, setZooming] = useState(false);
  const zoomTimer = useRef<number | undefined>(undefined);

  /* Scrub state: while the creator scrubs, draw their position rather than waiting for currentTime. */
  const now = clamp(currentTime, 0, span);
  const [scrub, setScrub] = useState<number | null>(null);
  const display = scrub ?? now;

  const scrubRef = useRef<number | null>(null);
  const nowRef = useRef(now);
  const ppsRef = useRef(pps);
  const spanRef = useRef(span);
  const interacting = useRef(false);
  const releaseTimer = useRef<number | undefined>(undefined);
  useLayoutEffect(() => {
    nowRef.current = now;
    ppsRef.current = pps;
    spanRef.current = span;
  });

  const base = useCallback(() => scrubRef.current ?? nowRef.current, []);
  const seek = useCallback((seconds: number) => {
    const next = clamp(seconds, 0, spanRef.current);
    scrubRef.current = next;
    setScrub(next);
    latest.current.onSeek(next);
  }, []);
  const hold = useCallback(() => {
    interacting.current = true;
    window.clearTimeout(releaseTimer.current);
  }, []);
  /** Hand the playhead back to currentTime once the player has caught up (or after a short grace). */
  const release = useCallback((delay = 250) => {
    interacting.current = false;
    window.clearTimeout(releaseTimer.current);
    releaseTimer.current = window.setTimeout(() => {
      scrubRef.current = null;
      setScrub(null);
    }, delay);
  }, []);
  useEffect(() => {
    if (scrub !== null && !interacting.current && Math.abs(now - scrub) < 0.04) {
      window.clearTimeout(releaseTimer.current);
      scrubRef.current = null;
      setScrub(null);
    }
  }, [now, scrub]);
  useEffect(() => () => {
    window.clearTimeout(releaseTimer.current);
    window.clearTimeout(zoomTimer.current);
  }, []);

  const zoomTo = useCallback((next: number) => {
    setZoom(clamp(next, MIN_PPS, MAX_PPS));
    setZooming(true);
    window.clearTimeout(zoomTimer.current);
    zoomTimer.current = window.setTimeout(() => setZooming(false), 220);
  }, []);

  const select = useCallback((id: string | undefined) => latest.current.onSelect?.(id), []);
  const onMarker = useCallback((marker: TimelineMarker) => {
    latest.current.onMarker?.(marker);
    seek(marker.at);
    release(300);
  }, [seek, release]);

  /* Wheel: scroll to scrub, ctrl/⌘ + wheel (and trackpad pinch, which arrives as ctrl + wheel) to zoom. */
  useEffect(() => {
    const element = trackRef.current;
    if (!element) return;
    let timer: number | undefined;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (event.ctrlKey || event.metaKey) {
        zoomTo(ppsRef.current * Math.exp(-clamp(event.deltaY, -50, 50) * 0.01));
        return;
      }
      const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      if (!delta) return;
      const pixels = event.deltaMode === 1 ? delta * 16 : event.deltaMode === 2 ? delta * element.clientWidth : delta;
      hold();
      seek(base() + pixels / ppsRef.current);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => release(150), 120);
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      element.removeEventListener("wheel", onWheel);
      window.clearTimeout(timer);
    };
  }, [empty, base, hold, release, seek, zoomTo]);

  /* Pointer: drag to scrub, two fingers to pinch-zoom. Capture starts only once a drag begins, so taps still click bars. */
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{ id: number; x: number; time: number; moved: boolean } | null>(null);
  const pinch = useRef<{ distance: number; pps: number } | null>(null);
  const suppressClick = useRef(false);
  const [dragging, setDragging] = useState(false);

  const spread = () => {
    const [a, b] = [...pointers.current.values()];
    return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if ((event.target as HTMLElement).closest("[data-no-scrub]")) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 1) {
      suppressClick.current = false;
      drag.current = { id: event.pointerId, x: event.clientX, time: base(), moved: false };
    } else if (pointers.current.size === 2) {
      if (drag.current?.moved) release();
      drag.current = null;
      setDragging(false);
      suppressClick.current = true;
      pinch.current = { distance: spread(), pps: ppsRef.current };
      for (const id of pointers.current.keys()) {
        try {
          event.currentTarget.setPointerCapture(id);
        } catch {
          // The pointer may already be gone.
        }
      }
    }
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pinch.current && pointers.current.size >= 2) {
      zoomTo(pinch.current.pps * (spread() / pinch.current.distance));
      return;
    }
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    const dx = event.clientX - current.x;
    if (!current.moved) {
      if (Math.abs(dx) < 4) return;
      current.moved = true;
      suppressClick.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      hold();
      setDragging(true);
    }
    // Dragging the strip right moves earlier footage under the playhead.
    seek(current.time - dx / ppsRef.current);
  };

  const onPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (drag.current?.id === event.pointerId) {
      if (drag.current.moved) release();
      drag.current = null;
      setDragging(false);
    }
  };

  /** Taps: the ruler seeks, empty space clears the selection. Bars and markers handle their own clicks. */
  const onClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    const target = event.target as HTMLElement;
    if (target.closest("[data-select], [data-no-scrub]")) return;
    if (target.closest("[data-ruler]")) {
      const rect = event.currentTarget.getBoundingClientRect();
      seek(base() + (event.clientX - rect.left - rect.width / 2) / ppsRef.current);
      release(300);
      return;
    }
    select(undefined);
  };
  const onClickCapture = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (suppressClick.current) {
      // The click that ends a drag or pinch must not select the bar it happened to land on.
      event.stopPropagation();
      event.preventDefault();
      suppressClick.current = false;
    }
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 2 : 0.5;
    let next: number;
    switch (event.key) {
      case "ArrowLeft":
        next = base() - step;
        break;
      case "ArrowRight":
        next = base() + step;
        break;
      case "PageUp":
        next = base() - 5;
        break;
      case "PageDown":
        next = base() + 5;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = spanRef.current;
        break;
      case "+":
      case "=":
        event.preventDefault();
        zoomTo(ppsRef.current * 1.25);
        return;
      case "-":
      case "_":
        event.preventDefault();
        zoomTo(ppsRef.current / 1.25);
        return;
      default:
        return;
    }
    event.preventDefault();
    seek(next);
    release(300);
  };

  /* Rendering */
  const offset = width / 2 - display * pps;
  const smooth = !playing && scrub === null && !dragging && !zooming && !reducedMotion;
  const cover = strip.frames.find(Boolean) ?? mainClips.find((clip) => clip.thumb)?.thumb;
  const brollRow = brollClips.length > 0;
  const videoTop = PAD_Y + RULER_H + GAP;

  const ruler = useMemo(
    () => <Ruler span={span} pps={pps} markers={markers} onMarker={onMarker} />,
    [span, pps, markers, onMarker],
  );
  const tracks = useMemo(
    () => (
      <Tracks
        span={span}
        pps={pps}
        videoUrl={videoUrl}
        strip={strip}
        wave={wave}
        mainClips={mainClips}
        brollClips={brollClips}
        layers={layers}
        selectedId={selectedId}
        select={select}
      />
    ),
    [span, pps, videoUrl, strip, wave, mainClips, brollClips, layers, selectedId, select],
  );

  if (empty) {
    return (
      <section aria-label="Timeline" className="w-full px-3 py-3 font-sans text-[var(--studio-text)] select-none">
        <div className="flex min-h-[88px] items-center justify-center gap-3 rounded-xl border border-dashed border-[var(--studio-line)] px-4 py-5">
          <AddButton onClick={() => latest.current.onAddMedia()} />
          <p className="text-[13px] text-[var(--studio-muted)]">Add clips to start your timeline</p>
        </div>
      </section>
    );
  }

  const gutterRow = "flex items-center justify-center";
  return (
    <section aria-label="Timeline" className="relative flex w-full font-sans text-[var(--studio-text)] select-none">
      {/* Left gutter: stays put while the tracks scroll. */}
      <div className="flex w-16 shrink-0 flex-col sm:w-[112px]" style={{ paddingTop: PAD_Y, paddingBottom: PAD_Y, gap: GAP }}>
        <div className={cn(gutterRow, "gap-1")} style={{ height: RULER_H }}>
          <button
            type="button"
            aria-label="Zoom out timeline"
            onClick={() => zoomTo(pps / 1.4)}
            disabled={pps <= MIN_PPS}
            className="hidden size-5 items-center justify-center rounded-full text-[var(--studio-muted)] outline-none hover:bg-[var(--studio-raised)] hover:text-[var(--studio-text)] focus-visible:ring-2 focus-visible:ring-[var(--studio-select)] disabled:opacity-30 sm:flex"
          >
            <Minus className="size-3" strokeWidth={2.5} />
          </button>
          <button
            type="button"
            aria-label="Zoom in timeline"
            onClick={() => zoomTo(pps * 1.4)}
            disabled={pps >= MAX_PPS}
            className="hidden size-5 items-center justify-center rounded-full text-[var(--studio-muted)] outline-none hover:bg-[var(--studio-raised)] hover:text-[var(--studio-text)] focus-visible:ring-2 focus-visible:ring-[var(--studio-select)] disabled:opacity-30 sm:flex"
          >
            <Plus className="size-3" strokeWidth={2.5} />
          </button>
        </div>
        <div className={cn(gutterRow, "gap-1 px-1")} style={{ height: VIDEO_H }}>
          <button
            type="button"
            aria-pressed={muted}
            aria-label={muted ? "Unmute clip audio" : "Mute clip audio"}
            onClick={() => latest.current.onToggleMute()}
            className="flex h-full w-14 flex-col items-center justify-center gap-1 rounded-md bg-[var(--studio-raised)] text-[var(--studio-text)] outline-none hover:bg-[var(--studio-raised-hover)] focus-visible:ring-2 focus-visible:ring-[var(--studio-select)]"
          >
            {muted ? <VolumeX className="size-[18px]" strokeWidth={2} /> : <Volume2 className="size-[18px]" strokeWidth={2} />}
            <span className="text-center text-[10px] leading-[1.15] text-[var(--studio-muted)]">{muted ? "Unmute" : "Mute clip audio"}</span>
          </button>
          <div className="hidden h-full w-11 flex-col items-center justify-center gap-1 sm:flex" title="Cover">
            <span
              aria-hidden
              className="block size-8 rounded-[6px] bg-[var(--studio-raised)] bg-cover bg-center ring-1 ring-[var(--studio-line)]"
              style={cover ? { backgroundImage: `url("${cover}")` } : undefined}
            />
            <span className="text-[10px] leading-none text-[var(--studio-muted)]">Cover</span>
          </div>
        </div>
        {/* Edits-style track headers: a raised cell per row, an eye for visual layers and a speaker for sound. */}
        {brollRow && (
          <div className={cn(gutterRow, "rounded-md bg-[var(--studio-raised)] text-[var(--studio-muted)]")} style={{ height: BROLL_H }} aria-hidden>
            <Eye className="size-3.5" strokeWidth={2} />
          </div>
        )}
        {layers.map((layer) => {
          const Icon = layer.id === "audio" || layer.id === "music" ? Volume2 : Eye;
          return (
            <div key={layer.id} className={cn(gutterRow, "rounded-md bg-[var(--studio-raised)] text-[var(--studio-muted)]")} style={{ height: LAYER_H }} aria-hidden>
              <Icon className="size-3.5" strokeWidth={2} />
            </div>
          );
        })}
      </div>

      {/* Track area: the tracks slide under a fixed playhead at its centre. */}
      <div
        ref={trackRef}
        className={cn("relative min-w-0 flex-1 overflow-hidden touch-pan-y", dragging ? "cursor-grabbing" : "cursor-grab")}
        style={{
          paddingTop: PAD_Y,
          paddingBottom: PAD_Y,
          maskImage: "linear-gradient(to right, transparent, black 14px, black calc(100% - 14px), transparent)",
          WebkitMaskImage: "linear-gradient(to right, transparent, black 14px, black calc(100% - 14px), transparent)",
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onLostPointerCapture={onPointerEnd}
        onClickCapture={onClickCapture}
        onClick={onClick}
      >
        {width > 0 && (
          <div
            className="flex flex-col will-change-transform"
            style={{
              gap: GAP,
              transform: `translate3d(${offset}px, 0, 0)`,
              transition: smooth ? "transform 180ms cubic-bezier(0.2, 0.8, 0.2, 1)" : "none",
            }}
          >
            {ruler}
            {tracks}
          </div>
        )}

        {/* "+" at the end of the video track, held at the right edge while the end is off screen. */}
        {width > 0 && (
          <AddButton
            onClick={() => latest.current.onAddMedia()}
            className="absolute z-20"
            style={{
              top: videoTop + (VIDEO_H - ADD_SIZE) / 2,
              left: Math.min(offset + span * pps + 10, width - ADD_SIZE - 10),
              transition: smooth ? "left 180ms cubic-bezier(0.2, 0.8, 0.2, 1)" : undefined,
            }}
          />
        )}

        {/* The fixed playhead, which is also the keyboard slider. */}
        <div
          role="slider"
          tabIndex={0}
          aria-label="Playhead"
          aria-orientation="horizontal"
          aria-valuemin={0}
          aria-valuemax={Math.round(span * 10) / 10}
          aria-valuenow={Math.round(display * 10) / 10}
          aria-valuetext={`${formatTime(display)} of ${formatTime(span)}`}
          onKeyDown={onKeyDown}
          className="group pointer-events-none absolute inset-y-0 left-1/2 z-10 w-[2px] -translate-x-1/2 bg-[var(--studio-playhead)] shadow-[0_0_0_1px_rgb(255_255_255/0.55)] outline-none"
        >
          <span
            aria-hidden
            className="absolute top-[3px] left-1/2 h-[14px] w-[10px] -translate-x-1/2 rounded-[4px] bg-[var(--studio-playhead)] shadow-[0_1px_3px_rgb(0_0_0/0.25)] group-focus-visible:ring-2 group-focus-visible:ring-[var(--studio-select)] group-focus-visible:ring-offset-1 group-focus-visible:ring-offset-[var(--studio-panel)]"
          />
        </div>
      </div>
    </section>
  );
}
