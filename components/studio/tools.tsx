"use client";

import { useState } from "react";
import { Captions, Check, Copy, Plus, Volume2, VolumeX } from "lucide-react";
import { cn } from "@/lib/utils";
import { VersionSummary } from "./versions";
import type { JobRecord, SuggestionReport } from "@/types";

const captionWords = {
  captions: { "active-word": "Highlights the spoken word", phrase: "A phrase at a time", "single-word": "One word at a time" },
  treatment: { outline: "Outlined text", "soft-shadow": "Soft shadow", pill: "Rounded card" },
  letterCase: { natural: "As spoken", uppercase: "All caps" },
  motion: { pop: "Pop in", fade: "Fade in", none: "No motion" },
  layout: { center: "Centre of the frame", lower: "Lower third" },
  scale: { compact: "Compact", restrained: "Restrained", prominent: "Prominent", oversized: "Oversized" },
  weight: { medium: "Medium", bold: "Bold", heavy: "Heavy" },
} as const;

const quickRevisions = [
  "Bigger captions",
  "Use shorter caption phrases",
  "Yellow emphasis on the active word",
  "Fade in each caption",
  "Captions in the lower third",
  "Remove the opening label",
];

function EmptyTool({ title, body }: { title: string; body: string }) {
  return (
    <div className="grid justify-items-center gap-2 py-8 text-center">
      <p className="text-[0.9375rem] font-semibold">{title}</p>
      <p className="max-w-[17rem] text-[0.8125rem] leading-relaxed text-[var(--studio-muted)]">{body}</p>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-10 items-center justify-between gap-3 border-t border-[var(--studio-line)] first:border-t-0">
      <dt className="text-[0.8125rem] text-[var(--studio-muted)]">{label}</dt>
      <dd className="min-w-0 truncate text-right text-sm">{children}</dd>
    </div>
  );
}

function Swatch({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5" title={`${label} ${color}`}>
      <span className="size-4 rounded-full ring-1 ring-inset ring-[rgb(23_20_15/0.14)]" style={{ background: color }} aria-hidden="true" />
      <span className="text-xs text-[var(--studio-muted)]">{label}</span>
      <span className="sr-only">{color}</span>
    </span>
  );
}

/**
 * The selected version's caption plan in words, and one-tap revisions. A revision chip puts its words in the AI edit
 * description and sets it to revise this version.
 */
export function CaptionsTool({ job, version, onRevise }: {
  /** The selected version, if it finished. */
  job?: JobRecord;
  version?: number;
  onRevise: (instruction: string) => void;
}) {
  if (!job || job.event.status !== "completed") {
    return <EmptyTool title="No finished version" body="Captions are styled during the edit. Choose or finish a version to see its caption style here." />;
  }
  const captions = job.event.result.captions;
  const plan = captions?.plan;

  return (
    <div className="grid gap-5">
      {plan ? (
        <section aria-label={`Caption style of version ${version}`}>
          <div className="flex items-center gap-2">
            <Captions size={18} strokeWidth={1.75} className="text-[var(--studio-muted)]" aria-hidden="true" />
            <p className="text-sm font-semibold">Version {version} captions</p>
          </div>
          <dl className="mt-2 rounded-lg border border-[var(--studio-line)] bg-[var(--studio-panel)] shadow-xs px-3">
            <Row label="Style">{captionWords.captions[plan.captions]}</Row>
            <Row label="Look">{captionWords.treatment[plan.treatment]}</Row>
            <Row label="Case">{captionWords.letterCase[plan.letterCase]}</Row>
            <Row label="Motion">{captionWords.motion[plan.motion]}</Row>
            <Row label="Position">{captionWords.layout[plan.layout]}</Row>
            <Row label="Size">{captionWords.scale[plan.scale]}, {captionWords.weight[plan.weight].toLowerCase()}</Row>
            <Row label="Words per line">{plan.wordsPerLine}</Row>
            {plan.openingLabel && <Row label="Opening label">&ldquo;{plan.openingLabel}&rdquo;</Row>}
            <div className="flex min-h-10 flex-wrap items-center justify-between gap-3 border-t border-[var(--studio-line)]">
              <dt className="text-[0.8125rem] text-[var(--studio-muted)]">Colours</dt>
              <dd className="flex flex-wrap gap-3">
                <Swatch color={plan.color} label="Text" />
                <Swatch color={plan.background} label="Card" />
                <Swatch color={plan.accent} label="Accent" />
              </dd>
            </div>
          </dl>
          <div className="mt-2"><VersionSummary job={job} /></div>
        </section>
      ) : (
        <p className="rounded-lg border border-[var(--studio-line)] bg-[var(--studio-panel)] shadow-xs px-3 py-2.5 text-[0.8125rem] text-[var(--studio-muted)]">
          The editor didn&rsquo;t report a caption plan for version {version}. You can still ask for caption changes below.
        </p>
      )}

      <section aria-labelledby="caption-revisions">
        <p id="caption-revisions" className="text-sm font-semibold">Change the captions</p>
        <p className="mt-0.5 text-[0.8125rem] text-[var(--studio-muted)]">Adds the change to a revision of version {version} in AI edit.</p>
        <ul className="mt-2.5 flex flex-wrap gap-1.5">
          {quickRevisions.map((chip) => (
            <li key={chip}>
              <button type="button" onClick={() => onRevise(chip)}
                className="flex min-h-7 items-center gap-1 rounded-sm border border-border bg-card px-2 text-[0.8125rem] text-muted-foreground transition-colors hover:border-input hover:bg-secondary hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <Plus size={12} aria-hidden="true" className="opacity-60" />{chip}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/** Preview volume and mute (they change only what you hear here, not the video), and the suggestions' read-aloud script. */
export function AudioTool({ ready, muted, volume, onMute, onVolume, report, job }: {
  /** A finished version is loaded in the preview. */
  ready: boolean;
  muted: boolean;
  volume: number;
  onMute: (muted: boolean) => void;
  onVolume: (volume: number) => void;
  report?: SuggestionReport;
  job?: JobRecord;
}) {
  const [copied, setCopied] = useState(false);
  const audio = job?.plan?.audio;

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="grid gap-5">
      <section aria-labelledby="audio-preview">
        <p id="audio-preview" className="text-sm font-semibold">Original audio</p>
        <p className="mt-0.5 text-[0.8125rem] text-[var(--studio-muted)]">Changes what you hear in this preview only. The exported video keeps its sound.</p>
        <div className={cn("mt-3 flex items-center gap-3 rounded-lg border border-[var(--studio-line)] bg-[var(--studio-panel)] shadow-xs px-3 py-2.5", !ready && "opacity-50")}>
          <button type="button" onClick={() => onMute(!muted)} disabled={!ready} aria-pressed={muted} aria-label={muted ? "Unmute original audio" : "Mute original audio"}
            className="grid size-9 shrink-0 place-items-center rounded-full bg-[var(--studio-raised)] text-[var(--studio-text)] transition-colors hover:bg-[var(--studio-raised-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:hover:bg-[var(--studio-raised)]">
            {muted ? <VolumeX size={18} strokeWidth={1.75} aria-hidden="true" /> : <Volume2 size={18} strokeWidth={1.75} aria-hidden="true" />}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={muted ? 0 : volume}
            disabled={!ready}
            onChange={(event) => onVolume(Number(event.target.value))}
            aria-label="Preview volume"
            className="studio-range h-1 min-w-0 flex-1"
          />
          <span className="w-9 text-right text-xs tabular-nums text-[var(--studio-muted)]">{Math.round((muted ? 0 : volume) * 100)}%</span>
        </div>
        {!ready && <p className="mt-2 text-xs text-[var(--studio-muted)]">Available when a finished version is in the preview.</p>}
      </section>

      {audio && (
        <section aria-labelledby="audio-plan">
          <p id="audio-plan" className="text-sm font-semibold">In this edit</p>
          <dl className="mt-2 rounded-lg border border-[var(--studio-line)] bg-[var(--studio-panel)] shadow-xs px-3">
            <Row label="Music">{audio.musicAssetId ? "Added" : "None"}</Row>
            {audio.musicGainDb !== undefined && <Row label="Music level">{audio.musicGainDb} dB</Row>}
            {audio.duckUnderSpeech !== undefined && <Row label="Lower music under speech">{audio.duckUnderSpeech ? "Yes" : "No"}</Row>}
            {audio.loudnessLufs !== undefined && <Row label="Loudness">{audio.loudnessLufs} LUFS</Row>}
          </dl>
        </section>
      )}

      <section aria-labelledby="audio-voiceover">
        <div className="flex items-center justify-between gap-3">
          <p id="audio-voiceover" className="text-sm font-semibold">Suggestions script</p>
          {report?.voiceover && (
            <button type="button" onClick={() => void copy(report.voiceover)}
              className="flex h-7 items-center gap-1.5 rounded-sm border border-border bg-card px-2 text-xs font-medium text-muted-foreground shadow-xs transition-colors hover:border-input hover:bg-secondary hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
              {copied ? "Copied" : "Copy script"}
            </button>
          )}
        </div>
        {report?.voiceover ? (
          <p className="mt-2 whitespace-pre-wrap rounded-lg border border-[var(--studio-line)] bg-[var(--studio-panel)] shadow-xs px-3 py-2.5 text-sm leading-relaxed text-[var(--studio-text)]">{report.voiceover}</p>
        ) : (
          <p className="mt-0.5 text-[0.8125rem] text-[var(--studio-muted)]">Get suggestions for this version to get a script you can read over it.</p>
        )}
      </section>
    </div>
  );
}
