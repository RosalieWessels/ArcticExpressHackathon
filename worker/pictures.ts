import { execFile } from "node:child_process";
import { open, rm } from "node:fs/promises";
import { join } from "node:path";
import type { Word } from "./analysis.ts";
import { promisify } from "node:util";
import { maxOverlayImageBytes, maxOverlayImages, maxPictures, type PictureCue } from "./caption-plan.ts";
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
const userAgent = "AtelierHackathonDemo/0.1 (https://github.com/RosalieWessels/ArcticExpressHackathon)";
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

async function downloadPicture(url: string, file: string, workspace: string, headers?: HeadersInit) {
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

/** Search for a topical Commons raster image whose metadata identifies it as public domain or CC0. */
async function findPhoto(query: string, used: Set<string>) {
  const terms = query.toLowerCase().match(/[\p{L}\p{N}]+/gu)?.filter((word) => word.length > 2) ?? [];
  if (!terms.length) return undefined;
  const url = new URL("https://commons.wikimedia.org/w/api.php");
  url.search = new URLSearchParams({
    action: "query", format: "json", generator: "search", gsrnamespace: "6", gsrlimit: "12",
    gsrsearch: terms.join(" ") + " filetype:bitmap", prop: "imageinfo",
    iiprop: "url|mime|size|extmetadata", iiextmetadatafilter: "LicenseShortName", iiurlwidth: "900",
  }).toString();
  const response = await fetch(url, { headers: { "user-agent": userAgent }, redirect: "error", signal: AbortSignal.timeout(15_000) });
  if (!response.ok) return undefined;
  const data = await response.json() as { query?: { pages?: Record<string, CommonsFile> } };
  const files = Object.values(data.query?.pages ?? {}).sort((a, b) => (a.index ?? 99) - (b.index ?? 99));
  for (const file of files) {
    const info = file.imageinfo?.[0];
    const title = (file.title ?? "").replace(/^File:/, "");
    const license = info?.extmetadata?.LicenseShortName?.value?.trim() ?? "";
    const width = info?.thumbwidth ?? 0;
    const height = info?.thumbheight ?? 0;
    if (!title || used.has(title) || !info?.thumburl || !["image/jpeg", "image/png", "image/webp"].includes(info.mime ?? "") ||
        !/^(Public domain|CC0(?: 1\.0)?|PDM(?: 1\.0)?)$/i.test(license) ||
        width < 400 || height < 200 || Math.max(width / height, height / width) >= 3) continue;
    const titleWords = new Set<string>(title.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
    if (!terms.every((term) => titleWords.has(term) || titleWords.has(term + "s"))) continue;
    const thumbnail = new URL(info.thumburl);
    if (thumbnail.origin === "https://upload.wikimedia.org") return { title, url: thumbnail.href };
  }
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
export function pictureClips(pictures: Picture[], width: number, height: number, faces: FaceSample[]) {
  const area = safeArea(width, height);
  return pictures.map((picture, index) => {
    const face: Box | undefined = faceDuring(faces, picture.start, picture.end);
    const gap = Math.round(height * 0.025);
    const roomBottom = face ? face.y - gap : area.graphicsBottom;
    const room = roomBottom - area.top;
    const maxWidth = (area.right - area.left) * 0.7;
    const cardHeight = Math.min(room, maxWidth * 0.75);
    const treatment = picture.contain ? " contain" : "";
    const timing = `data-start="${picture.start.toFixed(3)}" data-duration="${(picture.end - picture.start).toFixed(3)}" data-track-index="3"`;
    if (cardHeight >= height * 0.2) {
      const cardWidth = Math.round(Math.min(maxWidth, cardHeight * 1.33));
      const left = Math.round((area.left + area.right - cardWidth) / 2);
      const top = Math.round(roomBottom - cardHeight);
      return `<div id="picture-${index}" class="clip picture card${treatment}" ${timing} style="left:${left}px;top:${top}px;width:${cardWidth}px;height:${Math.round(cardHeight)}px"><img src="${picture.file}" alt=""></div>`;
    }
    return `<div id="picture-${index}" class="clip picture full${treatment}" ${timing}><img src="${picture.file}" alt=""></div>`;
  }).join("");
}

export function pictureStyles(width: number) {
  const radius = Math.round(width * 0.04);
  const border = Math.max(3, Math.round(width * 0.009));
  return `.picture{position:absolute;z-index:1;overflow:hidden}
.picture img{width:100%;height:100%;object-fit:cover;display:block;transform-origin:50% 45%}
.picture.card{border-radius:${radius}px;border:${border}px solid #fff;box-shadow:0 ${Math.round(width * 0.02)}px ${Math.round(width * 0.05)}px #0008;background:#111}
.picture.full{inset:0}
.picture.contain img{object-fit:contain}
.picture.full.contain{background:#111}`;
}

/** GSAP for the pictures: pop in on the word, slow push-in while shown, quick exit. */
export const pictureTimeline = `
  for (const picture of document.querySelectorAll(".picture")) {
    const start = Number(picture.dataset.start);
    const end = start + Number(picture.dataset.duration);
    const image = picture.querySelector("img");
    if (picture.classList.contains("card")) {
      tl.fromTo(picture, {scale:0.55, opacity:0, rotation:-5, y:30}, {scale:1, opacity:1, rotation:0, y:0, duration:0.3, ease:"back.out(1.7)", immediateRender:false}, start);
      tl.to(picture, {scale:0.9, opacity:0, duration:0.18, ease:"power2.in"}, end - 0.18);
    } else {
      tl.fromTo(picture, {opacity:0}, {opacity:1, duration:0.15, immediateRender:false}, start);
      tl.to(picture, {opacity:0, duration:0.15}, end - 0.15);
    }
    if (!picture.classList.contains("contain")) tl.fromTo(image, {scale:1}, {scale:1.1, duration:end - start, ease:"none", immediateRender:false}, start);
  }`;
