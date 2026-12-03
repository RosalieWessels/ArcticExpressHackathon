"use client";

import { useId, useRef, useState, type DragEvent } from "react";
import { AlertCircle, Film, Loader2, Plus, RotateCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { clock, roleLabels, type ClipMeta, type Role } from "./media";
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
  broll: "Cutaways: screens, places, hands, details",
  reference: "Reels whose editing style you want",
};

export function MediaBin({ assets, meta, uploads, maxUploadBytes, onFiles, onRetry, onMove }: {
  assets: VideoAsset[];
  meta: Record<string, ClipMeta>;
  uploads: PendingUpload[];
  maxUploadBytes: number;
  onFiles: (files: File[], role: Role) => void;
  onRetry: (upload: PendingUpload) => void;
  onMove: (assetId: string, role: "clip" | "broll") => void;
}) {
  const roleOf = (asset: VideoAsset): Role => (asset.kind === "reference" ? "reference" : meta[asset.id]?.role === "broll" ? "broll" : "clip");
  const limit = maxUploadBytes >= 1024 ** 3 ? `${Math.round(maxUploadBytes / 1024 ** 3)} GB` : `${Math.round(maxUploadBytes / 1024 ** 2)} MB`;

  return (
    <div className="flex flex-col gap-6">
      {(["clip", "broll", "reference"] as const).map((role) => (
        <DropSection
          key={role}
          role={role}
          limit={limit}
          assets={assets.filter((asset) => roleOf(asset) === role)}
          uploads={uploads.filter((upload) => upload.role === role)}
          meta={meta}
          onFiles={onFiles}
          onRetry={onRetry}
          onMove={onMove}
        />
      ))}
    </div>
  );
}

function DropSection({ role, limit, assets, uploads, meta, onFiles, onRetry, onMove }: {
  role: Role;
  limit: string;
  assets: VideoAsset[];
  uploads: PendingUpload[];
  meta: Record<string, ClipMeta>;
  onFiles: (files: File[], role: Role) => void;
  onRetry: (upload: PendingUpload) => void;
  onMove: (assetId: string, role: "clip" | "broll") => void;
}) {
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const empty = !assets.length && !uploads.length;

  const drop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    const files = [...event.dataTransfer.files];
    if (files.length) onFiles(files, role);
  };

  return (
    <section
      aria-labelledby={`${inputId}-title`}
      onDragOver={(event) => { event.preventDefault(); setOver(true); }}
      onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setOver(false); }}
      onDrop={drop}
      className={cn("rounded-2xl transition-colors", over && "bg-aurora/[0.08] outline outline-1 outline-aurora/60")}
    >
      <div className="flex items-baseline justify-between">
        <h3 id={`${inputId}-title`} className="text-sm font-semibold">{roleLabels[role]}</h3>
        {!empty && <span className="text-xs tabular-nums text-white/45">{assets.length + uploads.length}</span>}
      </div>

      <input
        ref={input}
        id={inputId}
        type="file"
        multiple
        accept="video/mp4,video/webm,video/quicktime,.mov,.m4v"
        className="sr-only"
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          if (files.length) onFiles(files, role);
          event.target.value = "";
        }}
      />

      {empty ? (
        <label
          htmlFor={inputId}
          className="mt-2 flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border border-dashed border-white/20 px-4 py-5 text-center transition-colors hover:border-white/40 hover:bg-white/[0.03]"
        >
          <Plus size={18} className="text-white/60" aria-hidden="true" />
          <span className="text-sm text-white/85">Drop files or browse</span>
          <span className="text-xs text-white/45">{hints[role]}</span>
        </label>
      ) : (
        <ul className="mt-2 flex flex-col">
          {uploads.map((upload) => (
            <li key={upload.key} className="flex items-center gap-3 border-t border-white/[0.07] py-2 first:border-t-0">
              <Thumb src={upload.thumb} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">{upload.name}</p>
                {upload.status === "failed" ? (
                  <p className="flex items-center gap-1.5 text-xs text-[#ffb4a6]"><AlertCircle size={12} aria-hidden="true" />{upload.error}</p>
                ) : (
                  <>
                    <p className="text-xs text-white/50">
                      {upload.status === "uploading" ? `Uploading ${Math.round(upload.progress * 100)}%` : "Processing"}
                    </p>
                    <span className="mt-1 block h-0.5 rounded-full bg-white/10">
                      <span className="block h-full rounded-full bg-aurora transition-[width] duration-200" style={{ width: `${Math.max(4, upload.progress * 100)}%` }} />
                    </span>
                  </>
                )}
              </div>
              {upload.status === "failed" ? (
                <button type="button" onClick={() => onRetry(upload)} aria-label={`Retry ${upload.name}`} className="grid size-7 place-items-center rounded-full text-white/70 hover:bg-white/10 hover:text-white">
                  <RotateCw size={14} />
                </button>
              ) : upload.status === "processing" && <Loader2 size={14} className="animate-spin text-white/50" aria-hidden="true" />}
            </li>
          ))}
          {assets.map((asset) => (
            <li key={asset.id} className="group flex items-center gap-3 border-t border-white/[0.07] py-2 first:border-t-0">
              <Thumb src={meta[asset.id]?.thumb} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">{asset.filename}</p>
                <p className="text-xs text-white/65">{asset.error ?? (asset.ready ? clock(meta[asset.id]?.duration ?? asset.durationSeconds) || "Ready" : "Downloading…")}</p>
              </div>
              {role !== "reference" && (
                <button
                  type="button"
                  onClick={() => onMove(asset.id, role === "clip" ? "broll" : "clip")}
                  className="rounded-full px-2 py-1 text-xs text-white/45 opacity-0 transition-opacity hover:bg-white/10 hover:text-white focus-visible:opacity-100 group-hover:opacity-100"
                >
                  {role === "clip" ? "Use as B-roll" : "Use as clip"}
                </button>
              )}
            </li>
          ))}
          <li className="pt-1">
            <label htmlFor={inputId} className="flex cursor-pointer items-center gap-2 rounded-lg py-1.5 text-xs text-white/55 hover:text-white">
              <Plus size={14} aria-hidden="true" />Add more, or drop here
            </label>
          </li>
        </ul>
      )}
      {role === "clip" && empty && <p className="mt-2 text-xs text-white/40">MP4, MOV or WebM, up to {limit} each.</p>}
    </section>
  );
}

function Thumb({ src }: { src?: string }) {
  return (
    <span className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-lg bg-white/[0.06]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src ? <img src={src} alt="" className="size-full object-cover" /> : <Film size={16} className="text-white/40" aria-hidden="true" />}
    </span>
  );
}
