import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Word } from "./analysis.ts";
import { maxPictures } from "./caption-plan.ts";
import { faceDuring, safeArea, type Box, type FaceSample } from "./editing-rules.ts";

/*
 * Picture pop-ups: a photo of the thing the speaker names, shown while they say it. Claude picks
 * the moments (the spoken word and a search query); the worker finds a freely licensed photo on
 * Wikimedia Commons and the composition animates it in. Photos never cover the face: they sit in
 * the free space above the head, or replace the whole frame for a moment while the voice and the
 * captions continue (worker/skills/reel-editing.md, hard rule 1).
 */

/** What Claude returns for each picture. */
export interface PictureCue { word: string; query: string }
/** A downloaded photo, timed to the spoken word. */
export interface Picture { file: string; start: number; end: number; query: string; source: string }

export { maxPictures };
const showSeconds = 1.8;
const userAgent = "AtelierHackathonDemo/0.1 (https://github.com/RosalieWessels/ArcticExpressHackathon)";

const normalize = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/** Cleans Claude's picks: short strings, at most four, no duplicates. */
export function cleanCues(cues: unknown): PictureCue[] {
  if (!Array.isArray(cues)) return [];
  const seen = new Set<string>();
  return cues.flatMap((cue) => {
    const word = typeof cue?.word === "string" ? cue.word.trim().slice(0, 40) : "";
    const query = typeof cue?.query === "string" ? cue.query.trim().slice(0, 60) : "";
    if (!word || !query || seen.has(normalize(query))) return [];
    seen.add(normalize(query));
    return [{ word, query }];
  }).slice(0, maxPictures);
}

/** When each cue's word is spoken: its first match after the previous picture, so pictures never overlap. */
function timeCues(cues: PictureCue[], words: Word[], duration: number) {
  const timed: (PictureCue & { start: number; end: number })[] = [];
  let after = 0;
  for (const cue of cues) {
    const target = normalize(cue.word.split(/\s+/)[0] ?? "");
    const hit = words.find((word) => word.start >= after && target && normalize(word.text).startsWith(target.slice(0, Math.max(4, target.length - 2))));
    if (!hit) continue;
    const start = Math.max(0, hit.start - 0.12);
    const end = Math.min(duration, start + showSeconds);
    if (end - start < 0.6) continue;
    timed.push({ ...cue, start, end });
    after = end + 0.2;
  }
  return timed.sort((a, b) => a.start - b.start);
}

interface Found { title: string; url: string; png: boolean }
type Pages<T> = { query?: { pages?: Record<string, T & { index?: number; title?: string }> } };

async function wikimedia<T>(host: string, params: Record<string, string>): Promise<(T & { index?: number; title?: string })[]> {
  const url = new URL(`https://${host}/w/api.php`);
  for (const [key, value] of Object.entries({ action: "query", format: "json", ...params })) url.searchParams.set(key, value);
  const response = await fetch(url, { headers: { "user-agent": userAgent }, signal: AbortSignal.timeout(15_000) });
  if (!response.ok) return [];
  const pages = Object.values(((await response.json()) as Pages<T>).query?.pages ?? {});
  return pages.sort((a, b) => (a.index ?? 99) - (b.index ?? 99));
}

const reasonableShape = (width = 0, height = 0) => width >= 400 && width / Math.max(1, height) < 2.2 && height / Math.max(1, width) < 2.2;

/**
 * A real photo for a query. First the lead photo of the best-matching English Wikipedia article (usually
 * the clearest picture of the thing itself), then a Wikimedia Commons file search. JPEG photos only, so
 * diagrams, logos and maps are skipped.
 */
async function findPhoto(query: string, used: Set<string>): Promise<Found | undefined> {
  const articles = await wikimedia<{ thumbnail?: { source: string; width: number; height: number }; pageimage?: string }>(
    "en.wikipedia.org", { generator: "search", gsrsearch: query, gsrlimit: "3", prop: "pageimages", piprop: "thumbnail|name", pithumbsize: "900" });
  for (const article of articles) {
    const image = article.thumbnail;
    if (image && article.pageimage && /\.jpe?g$/i.test(article.pageimage) && !used.has(article.pageimage) && reasonableShape(image.width, image.height)) {
      return { title: article.pageimage, url: image.source, png: false };
    }
  }
  const files = await wikimedia<{ imageinfo?: { thumburl?: string; mime?: string; thumbwidth?: number; thumbheight?: number }[] }>(
    "commons.wikimedia.org", { generator: "search", gsrnamespace: "6", gsrlimit: "10", gsrsearch: `${query} filetype:bitmap`,
      prop: "imageinfo", iiprop: "url|mime|size", iiurlwidth: "900" });
  for (const file of files) {
    const info = file.imageinfo?.[0];
    const title = (file.title ?? "").replace(/^File:/, "");
    if (info?.thumburl && info.mime === "image/jpeg" && !used.has(title) && reasonableShape(info.thumbwidth, info.thumbheight)) {
      return { title, url: info.thumburl, png: false };
    }
  }
  return undefined;
}

/** Downloads a photo for each cue into the workspace. Cues without a match or a photo are skipped. */
export async function fetchPictures(cues: PictureCue[], words: Word[], duration: number, workspace: string): Promise<Picture[]> {
  const timed = timeCues(cues, words, duration);
  // One at a time, so each moment gets a different photo.
  const used = new Set<string>();
  const results: (Picture | undefined)[] = [];
  for (const [index, cue] of timed.entries()) results.push(await (async () => {
    try {
      const photo = await findPhoto(cue.query, used);
      if (!photo) return undefined;
      used.add(photo.title);
      const image = await fetch(photo.url, { headers: { "user-agent": userAgent }, signal: AbortSignal.timeout(20_000) });
      if (!image.ok) return undefined;
      const extension = photo.png ? "png" : "jpg";
      const file = `picture-${index}.${extension}`;
      await writeFile(join(workspace, file), Buffer.from(await image.arrayBuffer()));
      return { file, start: cue.start, end: cue.end, query: cue.query, source: photo.title };
    } catch {
      return undefined;
    }
  })());
  const pictures = results.filter((picture): picture is Picture => Boolean(picture));
  for (const picture of pictures) console.log(`Picture "${picture.query}" at ${picture.start.toFixed(2)}s: ${picture.source} (Wikimedia).`);
  if (cues.length && !pictures.length) console.warn("No pictures could be found for the requested moments.");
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
    const timing = `data-start="${picture.start.toFixed(3)}" data-duration="${(picture.end - picture.start).toFixed(3)}" data-track-index="3"`;
    if (cardHeight >= height * 0.2) {
      const cardWidth = Math.round(Math.min(maxWidth, cardHeight * 1.33));
      const left = Math.round((area.left + area.right - cardWidth) / 2);
      const top = Math.round(roomBottom - cardHeight);
      return `<div id="picture-${index}" class="clip picture card" ${timing} style="left:${left}px;top:${top}px;width:${cardWidth}px;height:${Math.round(cardHeight)}px"><img src="${picture.file}" alt=""></div>`;
    }
    return `<div id="picture-${index}" class="clip picture full" ${timing}><img src="${picture.file}" alt=""></div>`;
  }).join("");
}

export function pictureStyles(width: number) {
  const radius = Math.round(width * 0.04);
  const border = Math.max(3, Math.round(width * 0.009));
  return `.picture{position:absolute;z-index:1;overflow:hidden}
.picture img{width:100%;height:100%;object-fit:cover;display:block;transform-origin:50% 45%}
.picture.card{border-radius:${radius}px;border:${border}px solid #fff;box-shadow:0 ${Math.round(width * 0.02)}px ${Math.round(width * 0.05)}px #0008;background:#111}
.picture.full{inset:0}`;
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
    tl.fromTo(image, {scale:1}, {scale:1.1, duration:end - start, ease:"none", immediateRender:false}, start);
  }`;
