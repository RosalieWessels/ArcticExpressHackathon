"use client";

import type { VideoAsset } from "@/types";

/** Clip roles in the studio. B-roll is stored as footage with `role: "broll"` on the server and is named in the brief. */
export type Role = "clip" | "broll" | "image" | "reference";

export const roleLabels: Record<Role, string> = {
  clip: "Clips",
  broll: "B-roll",
  image: "Images",
  reference: "Style references",
};

const contentTypes: Record<string, string> = { mov: "video/quicktime", mp4: "video/mp4", m4v: "video/mp4", webm: "video/webm" };

/** The upload API accepts MP4, WebM and QuickTime. Browsers often report .mov files with an empty type. */
export function videoContentType(file: File) {
  const extension = file.name.split(".").at(-1)?.toLowerCase();
  const type = (extension && contentTypes[extension]) || file.type;
  return ["video/mp4", "video/webm", "video/quicktime"].includes(type) ? type : undefined;
}

export function imageContentType(file: File) {
  const extension = file.name.split(".").at(-1)?.toLowerCase() ?? "";
  const types: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
  const type = types[extension] ?? file.type;
  return ["image/jpeg", "image/png", "image/webp"].includes(type) ? type : undefined;
}

export async function captureImageThumbnail(file: File): Promise<{ thumb?: string }> {
  try {
    const image = await createImageBitmap(file);
    try {
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 220 / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
      return { thumb: canvas.toDataURL("image/webp", 0.75) };
    } finally {
      image.close();
    }
  } catch {
    return {};
  }
}

/** PUT a file to a signed URL, reporting progress (fetch cannot report upload progress). */
export function putWithProgress(url: string, headers: Record<string, string>, file: File, onProgress: (fraction: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", url);
    for (const [name, value] of Object.entries(headers)) request.setRequestHeader(name, value);
    request.upload.onprogress = (event) => { if (event.lengthComputable) onProgress(event.loaded / event.total); };
    request.onload = () => (request.status >= 200 && request.status < 300
      ? resolve()
      : reject(new Error(`The upload was refused (${request.status}). Try the file again.`)));
    request.onerror = () => reject(new Error("The upload was interrupted. Check your connection and try again."));
    request.send(file);
  });
}

/** Grab a small frame and the duration from a local video file. Formats the browser can't decode return nothing. */
export async function captureThumbnail(file: File): Promise<{ thumb?: string; duration?: number }> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  const wait = (event: "loadeddata" | "seeked") => new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), 5000);
    video.addEventListener(event, () => { clearTimeout(timer); resolve(); }, { once: true });
    video.addEventListener("error", () => { clearTimeout(timer); reject(new Error("decode")); }, { once: true });
  });
  try {
    video.src = url;
    await wait("loadeddata");
    const duration = Number.isFinite(video.duration) ? video.duration : undefined;
    video.currentTime = Math.min(1, (duration ?? 3) / 3);
    await wait("seeked");
    const scale = 220 / Math.max(video.videoWidth, video.videoHeight, 1);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
    return { thumb: canvas.toDataURL("image/jpeg", 0.72), duration };
  } catch {
    return {};
  } finally {
    video.removeAttribute("src");
    URL.revokeObjectURL(url);
  }
}

export interface ClipMeta { role?: Role; thumb?: string; duration?: number }

/** A clip's role: this browser's choice first, then the role saved on the server, then a main clip. */
export function roleOf(asset: VideoAsset, meta: Record<string, ClipMeta>): Role {
  if (asset.kind === "reference") return "reference";
  if (asset.kind === "image") return "image";
  return (meta[asset.id]?.role ?? asset.role) === "broll" ? "broll" : "clip";
}

/** Per-project memory of roles and thumbnails, kept in the browser. */
export function loadClipMeta(projectId: string): Record<string, ClipMeta> {
  try {
    return JSON.parse(localStorage.getItem(`studio:${projectId}`) || "{}");
  } catch {
    return {};
  }
}

export function saveClipMeta(projectId: string, meta: Record<string, ClipMeta>) {
  try {
    localStorage.setItem(`studio:${projectId}`, JSON.stringify(meta));
  } catch {
    // Storage full or blocked: roles fall back to "clip", which only affects the brief.
  }
}

export function clock(seconds?: number) {
  if (seconds === undefined || !Number.isFinite(seconds)) return "";
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
