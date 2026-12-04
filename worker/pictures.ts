import { execFile } from "node:child_process";
import { open, rm } from "node:fs/promises";
import { join } from "node:path";
import type { Word } from "./analysis.ts";
import { promisify } from "node:util";
import { defaultPictureStyle, maxOverlayImageBytes, maxOverlayImages, maxPictures, type PictureCue, type PictureStyle } from "./caption-plan.ts";
import { sampleFrame } from "./claude-preview.ts";
import { downloadMedia } from "./media.ts";
import { faceDuring, safeArea, type Box, type FaceSample } from "./editing-rules.ts";

/*
 * Picture pop-ups: a photo of the thing the speaker names, shown while they say it. Claude picks
 * the moments (the spoken word and a search query); the worker finds a freely licensed photo on
 * Wikimedia Commons and the composition animates it in. Photos never cover the face: they sit in
 * the free space above the head, or replace the whole frame for a moment while the voice and the
 * captions continue (worker/skills/reel-editing.md, hard rule 1).
 */

/** An image timed on the main video. */
export interface Picture { file: string; start: number; end: number; query: string; source: string; contain?: boolean }
export interface OverlayImage { id: string; name: string; file: string; frame: string }

const exec = promisify(execFile);
const showSeconds = 1.8;
export const userAgent = "AtelierHackathonDemo/0.1 (https://github.com/RosalieWessels/ArcticExpressHackathon)";
const normalize = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

export function cleanCues(cues: unknown, images: OverlayImage[] = []): PictureCue[] {
  if (!Array.isArray(cues)) return [];
  const seen = new Set<string>();
  const available = new Set(images.map(({ id }) => id));
  return cues.flatMap((cue) => {
    const word = typeof cue?.word === "string" ? cue.word.trim().slice(0, 60) : "";
    const query = typeof cue?.query === "string" ? cue.query.trim().slice(0, 60) : "";
    const assetId = typeof cue?.assetId === "string" ? cue.assetId.trim() : "";
    const at = assetId && typeof cue?.at === "number" && cue.at >= 0 && cue.at <= 3600 ? cue.at : undefined;
    const key = assetId || normalize(query);
    if (!key || seen.has(key) || (assetId ? !available.has(assetId) || (!word && at === undefined) : !word)) return [];
    seen.add(key);
    return [{ word, query, ...(assetId && { assetId }), ...(at !== undefined && { at }) }];
  }).slice(0, maxPictures);
}

function timeCues(cues: PictureCue[], words: Word[], duration: number) {
  const timed = (cues.flatMap((cue) => {
    const target = normalize(cue.word.split(/\s+/)[0] ?? "");
    const hit = target && words.find((word) => normalize(word.text).startsWith(target.slice(0, Math.max(4, target.length - 2))));
    const when = hit ? hit.start : cue.assetId ? cue.at : undefined;
    if (when === undefined) return [];
    const start = Math.max(0, when - (hit ? 0.12 : 0));
    const end = Math.min(duration, start + showSeconds);
    return end - start >= 0.6 ? [{ ...cue, start, end }] : [];
  })).sort((a, b) => a.start - b.start || Number(Boolean(b.assetId)) - Number(Boolean(a.assetId)));
  let after = 0;
  return timed.filter((cue) => {
    if (cue.start < after) return false;
    after = cue.end + 0.2;
    return true;
  });
}

async function rasterize(input: string, output: string) {
  const file = await open(input);
  const magic = Buffer.alloc(12);
  try {
    await file.read(magic, 0, magic.length, 0);
  } finally {
    await file.close();
  }
  let format: string;
  if (magic.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) format = "png_pipe";
  else if (magic[0] === 255 && magic[1] === 216 && magic[2] === 255) format = "jpeg_pipe";
  else if (magic.toString("ascii", 0, 4) === "RIFF" && magic.toString("ascii", 8, 12) === "WEBP") format = "webp_pipe";
  else throw new Error("Expected a PNG, JPEG, or WebP image.");
  await exec("ffmpeg", [
    "-v", "error", "-nostdin", "-protocol_whitelist", "file", "-max_pixels", "45000000", "-f", format, "-i", input,
    "-vf", "scale=w=min(iw\\,1280):h=min(ih\\,1280):force_original_aspect_ratio=decrease",
    "-frames:v", "1", "-c:v", "png", "-pix_fmt", "rgba", "-update", "1", output,
  ], { timeout: 20_000 });
}

export async function downloadPicture(url: string, file: string, workspace: string, headers?: HeadersInit) {
  const output = join(workspace, file);
  const raw = output + ".download";
  try {
    await downloadMedia(url, raw, { timeoutMs: 20_000, maxBytes: maxOverlayImageBytes, headers });
    await rasterize(raw, output);
  } finally {
    await rm(raw, { force: true });
  }
}

export async function loadOverlayImages(images: { id: string; name: string; url: string }[] = [], workspace: string): Promise<OverlayImage[]> {
  const loaded: OverlayImage[] = [];
  for (const [index, image] of images.slice(0, maxOverlayImages).entries()) {
    const file = `uploaded-image-${index}.png`;
    try {
      await downloadPicture(image.url, file, workspace);
      const frame = await sampleFrame(join(workspace, file), 0);
      if (frame) loaded.push({ id: image.id, name: image.name, file, frame });
    } catch {
      console.warn(`Could not load uploaded image ${index + 1}.`);
    }
  }
  return loaded;
}

interface CommonsFile {
  title?: string;
  index?: number;
  imageinfo?: {
    thumburl?: string; mime?: string; thumbwidth?: number; thumbheight?: number;
    extmetadata?: { LicenseShortName?: { value?: string } };
  }[];
}

/**
 * Public-domain or CC0 raster images on Wikimedia Commons for a query, best match first. Strict matching needs every
 * query term in the file title (used when nobody looks at the result); loose matching needs one, for Claude Code,
 * which looks at the candidates and picks.
 */
export async function searchPhotos(query: string, { used = new Set<string>(), limit = 1, loose = false } = {}) {
  const terms = query.toLowerCase().match(/[\p{L}\p{N}]+/gu)?.filter((word) => word.length > 2) ?? [];
  if (!terms.length) return [];
  const url = new URL("https://commons.wikimedia.org/w/api.php");
  url.search = new URLSearchParams({
    action: "query", format: "json", generator: "search", gsrnamespace: "6", gsrlimit: loose ? "40" : "12",
    // Loose searches include SVG drawings (most diagrams); Commons serves them as PNG thumbnails.
    gsrsearch: terms.join(" ") + (loose ? "" : " filetype:bitmap"), prop: "imageinfo",
    iiprop: "url|mime|size|extmetadata", iiextmetadatafilter: "LicenseShortName", iiurlwidth: "900",
  }).toString();
  const response = await fetch(url, { headers: { "user-agent": userAgent }, redirect: "error", signal: AbortSignal.timeout(15_000) });
  if (!response.ok) return [];
  const data = await response.json() as { query?: { pages?: Record<string, CommonsFile> } };
  const files = Object.values(data.query?.pages ?? {}).sort((a, b) => (a.index ?? 99) - (b.index ?? 99));
  const found: { title: string; url: string; license: string; width: number; height: number }[] = [];
  for (const file of files) {
    const info = file.imageinfo?.[0];
    const title = (file.title ?? "").replace(/^File:/, "");
    const license = info?.extmetadata?.LicenseShortName?.value?.trim() ?? "";
    const width = info?.thumbwidth ?? 0;
    const height = info?.thumbheight ?? 0;
    if (!title || used.has(title) || !info?.thumburl || ![...["image/jpeg", "image/png", "image/webp"], ...(loose ? ["image/svg+xml"] : [])].includes(info.mime ?? "") ||
        !/^(Public domain|CC0(?: 1\.0)?|PDM(?: 1\.0)?)$/i.test(license) ||
        width < 400 || height < 200 || Math.max(width / height, height / width) >= 3) continue;
    const titleWords = new Set<string>(title.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
    const matches = terms.filter((term) => titleWords.has(term) || titleWords.has(term + "s")).length;
    if (loose ? !matches : matches < terms.length) continue;
    const thumbnail = new URL(info.thumburl);
    if (thumbnail.origin !== "https://upload.wikimedia.org") continue;
    found.push({ title, url: thumbnail.href, license, width, height });
    if (found.length >= limit) break;
  }
  return found;
}

async function findPhoto(query: string, used: Set<string>) {
  return (await searchPhotos(query, { used }))[0];
}

export async function fetchPictures(cues: PictureCue[], words: Word[], duration: number, workspace: string, uploads: OverlayImage[] = []): Promise<Picture[]> {
  const used = new Set<string>();
  const pictures: Picture[] = [];
  for (const [index, cue] of timeCues(cues, words, duration).entries()) {
    const { start, end, query } = cue;
    if (cue.assetId) {
      const image = uploads.find(({ id }) => cue.assetId === id);
      if (image) pictures.push({ file: image.file, source: "Upload", contain: true, query: image.name, start, end });
      continue;
    }
    try {
      const photo = await findPhoto(query, used);
      if (!photo) continue;
      const file = `picture-${index}.png`;
      await downloadPicture(photo.url, file, workspace, { "user-agent": userAgent });
      used.add(photo.title);
      pictures.push({ file, start, end, query, source: photo.title });
    } catch {
      // A missing photo leaves this beat on the speaker.
    }
  }
  for (const picture of pictures) console.log(`Picture at ${picture.start.toFixed(2)}s: ${picture.source}.`);
  return pictures;
}

/**
 * Where each picture goes: a card in the free space above the face, or the whole frame when the
 * face leaves too little room. Returns HTML elements (track 3) for the composition.
 */
/**
 * Photo cards pop up next to the speaker's head: above it, or beside it on the side with more room, never over
 * the face. The card takes the largest of those spaces that fits it at a readable size. Only when the face leaves
 * no such space does the photo fill the frame. Returns HTML elements (track 3) for the composition.
 */
export function pictureClips(pictures: Picture[], width: number, height: number, faces: FaceSample[], style: PictureStyle = defaultPictureStyle) {
  const area = safeArea(width, height);
  const scale = width / 1080;
  const frame = Math.round((style.border + 6) * scale);
  return pictures.map((picture, index) => {
    const face: Box | undefined = faceDuring(faces, picture.start, picture.end);
    const gap = Math.round(height * 0.02) + frame;
    const treatment = picture.contain ? " contain" : "";
    const timing = `data-start="${picture.start.toFixed(3)}" data-duration="${(picture.end - picture.start).toFixed(3)}" data-track-index="3"`;
    const card = cardPlace(face, area, gap, width, height);
    if (card) {
      // Tilt away from the face: left of the head leans left, right of it leans right; above alternates.
      const lean = card.side === "left" ? -1 : card.side === "right" ? 1 : index % 2 ? 1 : -1;
      return `<div id="picture-${index}" class="clip picture card${treatment}" ${timing} data-rotate="${(lean * style.tilt).toFixed(1)}" style="left:${card.x}px;top:${card.y}px;width:${card.w}px;height:${card.h}px"><img src="${picture.file}" alt=""></div>`;
    }
    return `<div id="picture-${index}" class="clip picture full${treatment}" ${timing}><img src="${picture.file}" alt=""></div>`;
  }).join("");
}

/** The biggest card that fits above or beside the face inside the safe area, or undefined when none is big enough. */
function cardPlace(face: Box | undefined, area: ReturnType<typeof safeArea>, gap: number, width: number, height: number) {
  const minWidth = width * 0.26;
  const minHeight = height * 0.13;
  type Region = { side: "above" | "left" | "right"; x: number; y: number; w: number; h: number; aspect: number };
  const regions: Region[] = face ? [
    { side: "above", x: area.left, y: area.top, w: area.right - area.left, h: face.y - gap - area.top, aspect: 4 / 3 },
    { side: "left", x: area.left, y: area.top, w: face.x - gap - area.left, h: Math.min(area.graphicsBottom, face.y + face.h) - area.top, aspect: 4 / 5 },
    { side: "right", x: face.x + face.w + gap, y: area.top, w: area.right - face.x - face.w - gap, h: Math.min(area.graphicsBottom, face.y + face.h) - area.top, aspect: 4 / 5 },
  ] : [{ side: "above", x: area.left, y: area.top, w: area.right - area.left, h: (area.graphicsBottom - area.top) * 0.55, aspect: 4 / 3 }];
  let best: (Region & { cardW: number; cardH: number }) | undefined;
  for (const region of regions) {
    if (region.w <= 0 || region.h <= 0) continue;
    const cardW = Math.min(region.w, region.h * region.aspect, (area.right - area.left) * (region.side === "above" ? 0.66 : 0.5));
    const cardH = cardW / region.aspect;
    if (cardW < minWidth || cardH < minHeight) continue;
    if (!best || cardW * cardH > best.cardW * best.cardH) best = { ...region, cardW, cardH };
  }
  if (!best) return undefined;
  const w = Math.round(best.cardW);
  const h = Math.round(best.cardH);
  const centerX = face ? face.x + face.w / 2 : (area.left + area.right) / 2;
  const centerY = face ? face.y + face.h * 0.35 : best.y + best.h / 2;
  const clamp = (value: number, low: number, high: number) => Math.round(Math.min(Math.max(value, low), Math.max(low, high)));
  if (best.side === "above") {
    // Sits just over the head, centered on it as far as the safe area allows.
    return { side: best.side, w, h, x: clamp(centerX - w / 2, best.x, best.x + best.w - w), y: clamp(best.y + best.h - h, best.y, best.y + best.h - h) };
  }
  // Beside the head: level with the face, hugging its side.
  const x = best.side === "left" ? best.x + best.w - w : best.x;
  return { side: best.side, w, h, x: Math.round(x), y: clamp(centerY - h / 2, best.y, best.y + best.h - h) };
}

/** Card frames follow the plan's pictureStyle (border, color, corner radius, shadow), scaled from 1080 px wide. */
export function pictureStyles(width: number, style: PictureStyle = defaultPictureStyle) {
  const scale = width / 1080;
  const shadow = { none: "none", soft: `0 ${Math.round(10 * scale)}px ${Math.round(28 * scale)}px #0005`, strong: `0 ${Math.round(22 * scale)}px ${Math.round(56 * scale)}px #000a` }[style.shadow];
  return `.picture{position:absolute;z-index:1;overflow:hidden}
.picture img{width:100%;height:100%;object-fit:cover;display:block;transform-origin:50% 45%}
.picture.card{border-radius:${Math.round(style.radius * scale)}px;border:${Math.round(style.border * scale)}px solid ${style.borderColor};box-shadow:${shadow};background:${style.borderColor}}
.picture.full{inset:0}
.picture.contain img{object-fit:contain}
.picture.full.contain{background:#111}`;
}

/** GSAP for the pictures: cards pop in on the word with an overshoot and a settling tilt, drift while shown, and pop out. */
export const pictureTimeline = `
  for (const picture of document.querySelectorAll(".picture")) {
    const start = Number(picture.dataset.start);
    const end = start + Number(picture.dataset.duration);
    const image = picture.querySelector("img");
    if (picture.classList.contains("card")) {
      const tilt = Number(picture.dataset.rotate || 0);
      tl.fromTo(picture, {scale:0.4, opacity:0, rotation:tilt * 2.5 || -6, y:28}, {scale:1, opacity:1, rotation:tilt, y:0, duration:0.34, ease:"back.out(1.9)", immediateRender:false}, start);
      tl.to(picture, {y:-8, rotation:tilt * 0.6, duration:Math.max(0.2, end - start - 0.55), ease:"sine.inOut"}, start + 0.34);
      tl.to(picture, {scale:0.85, opacity:0, duration:0.16, ease:"power2.in"}, end - 0.16);
    } else {
      tl.fromTo(picture, {opacity:0}, {opacity:1, duration:0.15, immediateRender:false}, start);
      tl.to(picture, {opacity:0, duration:0.15}, end - 0.15);
    }
    if (!picture.classList.contains("contain")) tl.fromTo(image, {scale:1}, {scale:1.06, duration:end - start, ease:"none", immediateRender:false}, start);
  }`;
