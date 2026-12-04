"use client";

import { useId, useRef, useState, type DragEvent, type ReactNode } from "react";
import { AlertCircle, Film, ImageIcon, Library, Loader2, Plus, RotateCw, Upload } from "lucide-react";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";
import { clock, roleLabels, roleOf, type ClipMeta, type Role } from "./media";
import type { VideoAsset } from "@/types";

export interface PendingUpload {
  key: string;
  name: string;
  role: Role;
  progress: number;
  status: "uploading" | "processing" | "failed";
  error?: string;
  thumb?: string;
  file: File;
}

const hints: Record<Role, string> = {
  clip: "Your main takes, talking to camera",
  broll: "Upload cutaways here. The editor places them where they fit.",
  image: "Photos, screenshots, and logos for overlays.",
  reference: "Paste a link to a reel whose editing style you want. We copy its captions, cuts and pacing.",
};

export function MediaBin({ assets, meta, uploads, maxUploadBytes, onFiles, onRetry, onMove, onBrowseLibrary, referenceLink }: {
  assets: VideoAsset[];
  meta: Record<string, ClipMeta>;
  uploads: PendingUpload[];
  maxUploadBytes: number;
  onFiles: (files: File[], role: Role) => void;
  onRetry: (upload: PendingUpload) => void;
  onMove: (assetId: string, role: "clip" | "broll") => void;
  /** Opens the content library picker to reuse clips from other projects. */
  onBrowseLibrary: () => void;
  /** The paste-a-link form: style references come only from links. */
  referenceLink?: ReactNode;
}) {
  const limit = maxUploadBytes >= 1024 ** 3 ? `${Math.round(maxUploadBytes / 1024 ** 3)} GB` : `${Math.round(maxUploadBytes / 1024 ** 2)} MB`;

  return (
    <div className="flex flex-col gap-5">
      {(["clip", "broll", "image", "reference"] as const).map((role) => (
        <DropSection
          key={role}
          role={role}
          assets={assets.filter((asset) => roleOf(asset, meta) === role)}
          uploads={uploads.filter((upload) => upload.role === role)}
          meta={meta}
          onFiles={onFiles}
          onRetry={onRetry}
          onMove={onMove}
          onBrowseLibrary={role === "clip" ? onBrowseLibrary : undefined}
          note={role === "clip" ? (
            <>MP4, MOV or WebM, up to {limit}.</>
          ) : role === "image" ? "JPEG, PNG, or WebP, up to 12 MiB each." : undefined}
          footer={role === "reference" ? referenceLink : undefined}
        />
      ))}
    </div>
  );
}

function DropSection({ role, assets, uploads, meta, onFiles, onRetry, onMove, onBrowseLibrary, note, footer }: {
  role: Role;
  assets: VideoAsset[];
  uploads: PendingUpload[];
  meta: Record<string, ClipMeta>;
  onFiles: (files: File[], role: Role) => void;
  onRetry: (upload: PendingUpload) => void;
  onMove: (assetId: string, role: "clip" | "broll") => void;
  onBrowseLibrary?: () => void;
  /** Small print under the empty drop zone. */
  note?: ReactNode;
  footer?: ReactNode;
}) {
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const empty = !assets.length && !uploads.length;
  // Style references come from a pasted link, not an upload.
  const uploadable = role !== "reference";

  const drop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    const files = [...event.dataTransfer.files];
    if (files.length) onFiles(files, role);
  };

  return (
    <section
      aria-labelledby={`${inputId}-title`}
      onDragOver={uploadable ? (event) => { event.preventDefault(); setOver(true); } : undefined}
      onDragLeave={uploadable ? (event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setOver(false); } : undefined}
      onDrop={uploadable ? drop : undefined}
      className={cn("-m-1.5 rounded-lg p-1.5 transition-colors", over && "bg-cobalt/[0.05] outline outline-1 outline-offset-0 outline-cobalt/50")}
    >
      <div className="flex items-center justify-between gap-2">
        <h3 id={`${inputId}-title`} className="flex items-center gap-2 text-sm font-semibold">
          {roleLabels[role]}
          {!empty && <span className="rounded-sm bg-muted px-1.5 py-px text-xs font-medium tabular-nums text-muted-foreground">{assets.length + uploads.length}</span>}
        </h3>
        {onBrowseLibrary && (
          <button type="button" onClick={onBrowseLibrary}
            className="-my-1 flex items-center gap-1.5 rounded-sm px-1.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-ink">
            <Library size={13} aria-hidden="true" />From library
          </button>
        )}
      </div>
      {empty && <p className="text-[0.8125rem] text-muted-foreground">{hints[role]}</p>}

      {uploadable && <input
        ref={input}
        id={inputId}
        type="file"
        multiple
        accept={role === "image" ? "image/jpeg,image/png,image/webp" : "video/mp4,video/webm,video/quicktime,.mov,.m4v"}
        className="peer sr-only"
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          if (files.length) onFiles(files, role);
          event.target.value = "";
        }}
      />}

      {!uploadable && empty ? null : empty ? (
        <label
          htmlFor={inputId}
          className={cn(
            "mt-2 flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed px-3 py-3 text-sm transition-colors",
            "peer-focus-visible:border-cobalt peer-focus-visible:shadow-[var(--shadow-focus)]",
            over ? "border-cobalt bg-cobalt/[0.06] text-cobalt" : "border-input text-muted-foreground hover:border-cobalt/60 hover:bg-cobalt/[0.03] hover:text-cobalt",
          )}
        >
          <Upload size={15} aria-hidden="true" />
          <span>Drop files or <span className="font-medium text-ink underline decoration-input underline-offset-4">browse</span></span>
        </label>
      ) : (
        <ul className="-mx-1.5 mt-1.5 flex flex-col">
          {uploads.map((upload) => (
            <motion.li key={upload.key} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="flex items-center gap-3 rounded-md px-1.5 py-1.5">
              <Thumb src={upload.thumb} image={role === "image"} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">{upload.name}</p>
                {upload.status === "failed" ? (
                  <p className="flex items-center gap-1.5 text-[0.8125rem] text-destructive"><AlertCircle size={12} aria-hidden="true" />{upload.error}</p>
                ) : (
                  <>
                    <p className="text-xs tabular-nums text-ochre">
                      {upload.status === "uploading" ? `Uploading ${Math.round(upload.progress * 100)}%` : "Processing"}
                    </p>
                    <span className="mt-1 block h-1 overflow-hidden rounded-full bg-muted">
                      <span className="block h-full rounded-full bg-lamp transition-[width] duration-200" style={{ width: `${Math.max(4, upload.progress * 100)}%` }} />
                    </span>
                  </>
                )}
              </div>
              {upload.status === "failed" ? (
                <button type="button" onClick={() => onRetry(upload)} aria-label={`Retry ${upload.name}`} className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-secondary hover:text-ink">
                  <RotateCw size={14} />
                </button>
              ) : upload.status === "processing" && <Loader2 size={14} className="animate-spin text-muted-foreground" aria-hidden="true" />}
            </motion.li>
          ))}
          {assets.map((asset) => (
            <motion.li key={asset.id} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="group flex items-center gap-3 rounded-md px-1.5 py-1.5 transition-colors hover:bg-muted/70">
              <Thumb src={meta[asset.id]?.thumb} image={role === "image"} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{asset.filename}</p>
                <p className={cn("text-xs tabular-nums", asset.error ? "text-destructive" : "text-muted-foreground")}>
                  {asset.error ?? (asset.ready
                    ? asset.referenceWork?.status === "working" ? "Analyzing style…"
                      : asset.referenceStyle ? "Style analyzed" : clock(meta[asset.id]?.duration ?? asset.durationSeconds) || "Ready"
                    : "Downloading…")}
                </p>
              </div>
              {(role === "clip" || role === "broll") && (
                <button
                  type="button"
                  onClick={() => onMove(asset.id, role === "clip" ? "broll" : "clip")}
                  className="shrink-0 rounded-sm border border-border bg-card px-2 py-1 text-xs text-muted-foreground opacity-0 shadow-xs transition-opacity hover:text-ink focus-visible:opacity-100 group-hover:opacity-100"
                >
                  {role === "clip" ? "Use as B-roll" : "Use as clip"}
                </button>
              )}
            </motion.li>
          ))}
          {uploadable && <li className="pt-0.5">
            <label htmlFor={inputId} className={cn(
              "flex min-h-9 cursor-pointer items-center gap-2 rounded-md border border-dashed px-2 text-[0.8125rem] transition-colors",
              "[input:focus-visible~ul_&]:border-cobalt [input:focus-visible~ul_&]:text-cobalt",
              over ? "border-cobalt bg-cobalt/[0.06] text-cobalt" : "border-transparent text-muted-foreground hover:border-cobalt/50 hover:text-cobalt",
            )}>
              <Plus size={14} aria-hidden="true" />Add more, or drop here
            </label>
          </li>}
        </ul>
      )}
      {note && empty && <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{note}</p>}
      {footer}
    </section>
  );
}

function Thumb({ src, image }: { src?: string; image: boolean }) {
  const Icon = image ? ImageIcon : Film;
  return (
    <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-[6px] bg-muted ring-1 ring-inset ring-border">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src ? <img src={src} alt="" className={cn("size-full", image ? "object-contain" : "object-cover")} /> : <Icon size={16} className="text-muted-foreground" aria-hidden="true" />}
    </span>
  );
}
