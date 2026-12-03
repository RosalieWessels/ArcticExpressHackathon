import type { Word } from "./analysis.ts";
import { captionColor, graphicLayerKinds, graphicLimits, graphicMotions, type GraphicCue, type GraphicLayer } from "./caption-plan.ts";
import { faceDuring, overlaps, safeArea, stripEmoji, type Box, type FaceSample } from "./editing-rules.ts";
import { logoPaths } from "./graphic-logos.ts";

export const graphicLogoNames = Object.keys(logoPaths);

export function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}

const limit = (value: number, min: number, max: number, fallback = min) =>
  Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
const cleanText = (value: unknown, size: number) => typeof value === "string" ? stripEmoji(value).slice(0, size) : "";
const color = (value: string, fallback: string) => typeof value === "string" && captionColor.test(value) ? value.toLowerCase() : fallback;
const logoPath = (logo: string) => Object.hasOwn(logoPaths, logo) ? logoPaths[logo as keyof typeof logoPaths] : undefined;
const logoMarkup = (path: string) => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${path}"/></svg>`;

/** Height range and minimum width per layer kind, in percent of the overlay. */
const layerSizes: Record<GraphicLayer["kind"], [number, number, number]> = {
  shape: [12, 100, 8],
  text: [30, 45, 12],
  logo: [22, 55, 6],
};

function cleanLayers(cue: GraphicCue, validWord: (index: number) => boolean): GraphicLayer[] {
  if (!Array.isArray(cue.layers)) return [];
  return cue.layers.slice(0, graphicLimits.layers).flatMap((layer) => {
    if (!layer || !graphicLayerKinds.includes(layer.kind)) return [];
    const value = cleanText(layer.value, graphicLimits.label);
    if ((layer.kind === "text" && !value) || (layer.kind === "logo" && !logoPath(value))) return [];
    // Bold by default: no hairlines or thin strokes, and text and logos large enough to read on a phone
    // without taking over the graphic. Percentages of the overlay, which is about three times wider than tall.
    const [minHeight, maxHeight, minWidth] = layerSizes[layer.kind];
    const width = limit(layer.width, minWidth, 100);
    const height = limit(layer.height, minHeight, maxHeight);
    const x = limit(layer.x, 0, 100 - width);
    const y = limit(layer.y, 0, 100 - height);
    const revealWord = validWord(layer.revealWord) && layer.revealWord >= cue.startWord && layer.revealWord <= cue.endWord
      ? layer.revealWord : cue.startWord;
    const poses = (Array.isArray(layer.poses) ? layer.poses : []).filter((pose) =>
      pose && validWord(pose.word) && pose.word > revealWord && pose.word <= cue.endWord)
      .sort((a, b) => a.word - b.word).slice(0, graphicLimits.poses).map((pose) => ({
        word: pose.word, x: limit(pose.x, -100, 100, 0), y: limit(pose.y, -100, 100, 0),
        scale: limit(pose.scale, 0.1, 2, 1), opacity: limit(pose.opacity, 0, 1, 1),
      }));
    return [{
      kind: layer.kind, value, x, y, width, height,
      radius: limit(layer.radius, 0, 100), color: color(layer.color, "#17151b"), revealWord, poses,
    }];
  });
}

/** The word at which a layer fades out (a pose to opacity 0), or Infinity when it stays until the scene ends. */
const hiddenAt = (layer: GraphicLayer) => layer.poses.find((pose) => pose.opacity <= 0.05)?.word ?? Infinity;

/** How much two layers overlap, as a share of the smaller one. */
function overlapShare(a: GraphicLayer, b: GraphicLayer) {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? (w * h) / Math.min(a.width * a.height, b.width * b.height) : 0;
}

/**
 * Text and logos never print over each other: a text or logo layer that overlaps one already kept, while both
 * are visible, is dropped. Shapes are backgrounds and may sit under anything.
 */
function withoutCollisions(layers: GraphicLayer[]) {
  const kept: GraphicLayer[] = [];
  for (const layer of layers) {
    const clash = layer.kind !== "shape" && kept.some((other) => other.kind !== "shape" &&
      layer.revealWord < hiddenAt(other) && other.revealWord < hiddenAt(layer) && overlapShare(layer, other) > 0.15);
    if (!clash) kept.push(layer);
  }
  return kept;
}

export function cleanGraphics(cues: GraphicCue[] | undefined, words: Word[]): GraphicCue[] {
  const validWord = (index: number) => Number.isInteger(index) && index >= 0 && index <= graphicLimits.word && Boolean(words[index]);
  if (!Array.isArray(cues)) return [];
  return cues.slice(0, graphicLimits.cues).flatMap((cue) => {
    if (!cue || !validWord(cue.startWord) || !validWord(cue.endWord) || cue.endWord < cue.startWord) return [];
    const items = (Array.isArray(cue.items) ? cue.items : []).slice(0, graphicLimits.items).flatMap((item) => {
      const label = cleanText(item?.label, graphicLimits.label);
      if (!label) return [];
      const logo = cleanText(item.logo, graphicLimits.logo).toLowerCase();
      return [{ label, logo: graphicLogoNames.includes(logo) ? logo : "", badge: cleanText(item.badge, graphicLimits.badge) }];
    });
    const stepCount = Number.isInteger(cue.stepCount) && cue.stepCount >= 2 ? Math.min(cue.stepCount, graphicLimits.steps) : 0;
    const layers = withoutCollisions(cleanLayers(cue, validWord));
    if (!items.length && !stepCount && !layers.length) return [];
    const stepWords = [...new Set(Array.isArray(cue.stepWords) ? cue.stepWords : [])]
      .filter((index) => validWord(index) && index > cue.startWord && index <= cue.endWord)
      .sort((a, b) => a - b).slice(0, Math.max(0, stepCount - 1));
    return [{
      startWord: cue.startWord, endWord: cue.endWord,
      items: layers.length ? [] : items, stepCount: layers.length ? 0 : stepCount, stepWords: layers.length ? [] : stepWords,
      ...(layers.length ? { layers } : {}),
      background: color(cue.background, "#fffdf9"), color: color(cue.color, "#17151b"), accent: color(cue.accent, "#ed612e"),
      motion: graphicMotions.includes(cue.motion) ? cue.motion : "pop",
    }];
  }).sort((a, b) => a.startWord - b.startWord);
}

export interface TimeRange { start: number; end: number }
export const timesOverlap = (a: TimeRange, b: TimeRange) => a.start < b.end && b.start < a.end;

interface Placement extends TimeRange {
  box: Box;
  unit: number;
  cue: GraphicCue;
}

export function placeGraphics(cues: GraphicCue[], words: Word[], duration: number, width: number, height: number,
  faces: FaceSample[], captions: (TimeRange & { box: Box })[]) {
  const area = safeArea(width, height);
  const placements: Placement[] = [];
  for (const cue of cues) {
    const start = Math.max(0, words[cue.startWord].start);
    const end = Math.min(duration, start + 12, Math.max(start + 1.35, words[cue.endWord].end + 0.45));
    const time = { start, end };
    if (end - start < 0.6 || placements.some((placed) => timesOverlap(placed, time))) continue;
    const face = faceDuring(faces, start, end);
    if (!face) continue;

    const gap = Math.round(width * 0.026);
    const bottom = Math.min(area.graphicsBottom, Math.floor(face.y) - gap);
    const unitsTall = cue.layers?.length ? 6.37
      : (cue.items.length ? 3.35 : 0) + (cue.stepCount ? 1.9 : 0) + (cue.items.length && cue.stepCount ? 1 : 0);
    const boxWidth = Math.round((area.right - area.left) * 0.97);
    const center = face.x + face.w / 2;
    const x = Math.round(Math.max(area.left, Math.min(area.right - boxWidth, center - boxWidth / 2)));
    const unit = Math.floor(Math.min(width * 0.038, height * 0.055, (bottom - area.top) / unitsTall));
    if (unit < Math.max(10, Math.round(Math.min(width, height) * 0.024))) continue;
    const box = { x, y: area.top, w: boxWidth, h: Math.ceil(unit * unitsTall) };
    if (captions.some((caption) => timesOverlap(caption, time) && overlaps(caption.box, box))) continue;
    placements.push({ ...time, box, unit, cue });
  }
  return placements;
}

/** Average advance of a heavy sans character, in em (Arial Black is about 0.72; Arial Bold about 0.6). */
const charEm = 0.7;

/**
 * The largest font that fits `text` in a box without breaking a word: one line, or two lines split at spaces
 * when the text has several words. Pixels in, pixels out.
 */
export function fitFont(text: string, width: number, height: number, max: number) {
  const usable = width * 0.92;
  const words = text.split(/\s+/).filter(Boolean);
  const longest = Math.max(1, ...words.map((word) => word.length));
  const oneLine = Math.min(max, usable / (text.length * charEm), height * 0.9 / 1.12);
  const twoLines = words.length > 1
    ? Math.min(max, usable / (longest * charEm), usable * 2 * 0.88 / (text.length * charEm), height * 0.9 / 2.24) : 0;
  return Math.max(oneLine, twoLines);
}

function layerClips(layers: GraphicLayer[], words: Word[], { box, end, unit }: Placement) {
  return layers.map((layer) => {
    const start = words[layer.revealWord].start;
    if (start >= end - 0.12) return "";
    const poses = layer.poses.map((pose) => ({
      at: words[pose.word].start,
      x: box.w * pose.x / 100, y: box.h * pose.y / 100, scale: pose.scale, opacity: pose.opacity,
    })).filter((pose) => pose.at < end - 0.12);
    const path = layer.kind === "logo" && logoPath(layer.value);
    const content = path ? logoMarkup(path) : layer.kind === "text" ? `<span>${escapeHtml(layer.value)}</span>` : "";
    const layerWidth = box.w * layer.width / 100;
    const layerHeight = box.h * layer.height / 100;
    const fontSize = layer.kind === "text" ? fitFont(layer.value, layerWidth, layerHeight, unit * 1.6) : Math.min(unit * 1.6, layerHeight * 0.7);
    // Always rounded: at least 35% of the shorter side, so a bar becomes a pill and a box a soft tile.
    const side = Math.min(layerWidth, layerHeight);
    const radius = Math.min(side / 2, Math.max(side * layer.radius / 100, side * 0.35));
    return `<div class="graphic-layer graphic-layer-${layer.kind}" data-on="${start}" data-poses='${JSON.stringify(poses)}' style="left:${layer.x}%;top:${layer.y}%;width:${layer.width}%;height:${layer.height}%;border-radius:${radius.toFixed(1)}px;color:${layer.color};font-size:${fontSize}px">${content}</div>`;
  }).join("");
}

export function graphicClips(placements: Placement[], words: Word[]) {
  return placements.map((placement, index) => {
    const { box, start, end, unit, cue } = placement;
    const items = cue.items.map(({ logo, label, badge }) => {
      const path = logoPath(logo);
      const icon = path ? logoMarkup(path) : "";
      return `<div class="graphic-item">${icon}<span>${escapeHtml(label)}</span>${badge ? `<b>${escapeHtml(badge)}</b>` : ""}</div>`;
    }).join("");
    // Estimated card width in em: each chip's label, logo, badge and padding, plus the gaps and the card padding.
    const cardEm = cue.items.reduce((total, item) => total + item.label.length * charEm + 1.24 +
      (logoPath(item.logo) ? 1.76 : 0) + (item.badge ? item.badge.length * charEm + 1.24 : 0), 1.2 + 0.5 * Math.max(0, cue.items.length - 1));
    const cardScale = Math.min(1, box.w / unit / Math.max(1, cardEm));
    const card = items ? `<div class="graphic-card" style="font-size:${cardScale.toFixed(3)}em">${items}</div>` : "";
    const markers = Array.from({ length: cue.stepCount }, (_, step) => {
      const at = step === 0 ? start : words[cue.stepWords[step - 1]]?.start;
      const timing = at !== undefined && at < end - 0.16 ? ` data-on="${at}"` : "";
      return `<span class="graphic-step${step === 0 ? " current" : ""}"${timing}>${step + 1}</span>`;
    }).join("");
    const steps = markers ? `<div class="graphic-steps">${markers}</div>` : "";
    const custom = cue.layers?.length
      ? `<div class="graphic-canvas" style="height:${box.h}px">${layerClips(cue.layers, words, placement)}</div>` : "";
    return `<div id="graphic-${index}" class="clip graphic" data-start="${start}" data-duration="${end - start}" data-track-index="4" data-motion="${cue.motion}" style="left:${box.x}px;top:${box.y}px;width:${box.w}px;font-size:${unit}px;--paper:${cue.background};--ink:${cue.color};--accent:${cue.accent}"><div class="graphic-content">${card}${steps}${custom}</div></div>`;
  }).join("");
}

// Bold and rounded: heavy type, chunky fills and pill shapes, no hairline dividers or thin connectors.
export const graphicStyles = `
.graphic{position:absolute;z-index:1;color:var(--ink);font-family:"Arial Black","Arial Rounded MT Bold",Arial,sans-serif;font-weight:900}
.graphic-content{display:flex;flex-direction:column;align-items:center;gap:1em}
.graphic-card{box-sizing:border-box;min-height:3.35em;max-width:100%;display:flex;align-items:center;justify-content:center;gap:0.5em;padding:0.45em 0.6em;background:var(--paper);border-radius:1.68em;box-shadow:0 0.45em 1.2em #17131f40}
.graphic-item{position:relative;min-width:0;display:flex;align-items:center;justify-content:center;gap:0.4em;padding:0.32em 0.62em;border-radius:1.2em;background:color-mix(in srgb, var(--ink) 7%, transparent);letter-spacing:-0.03em;line-height:1.06}
.graphic-item svg{width:1.36em;height:1.36em;flex:none;fill:currentColor}
.graphic-item span{white-space:nowrap}
.graphic-item b{flex:none;padding:0.08em 0.42em;border-radius:1em;background:var(--accent);color:#fffdf9}
.graphic-steps{position:relative;isolation:isolate;display:flex;justify-content:space-between;align-items:center;gap:0.36em;width:73%;height:1.9em}
.graphic-steps::before{content:"";position:absolute;z-index:-1;inset-inline:0.95em;height:0.7em;border-radius:1em;background:var(--paper);box-shadow:0 0.12em 0.3em #17131f30}
.graphic-step{display:grid;place-items:center;width:1.9em;height:1.9em;border-radius:50%;background:var(--paper);box-shadow:0 0.18em 0.45em #17131f45}
.graphic-step.current{background:var(--accent);color:#fffdf9}
.graphic-canvas{position:relative;width:100%;overflow:hidden}
.graphic-layer{position:absolute;display:grid;place-items:center;text-align:center;line-height:1.12;opacity:0}
.graphic-layer-shape{background:currentColor}
.graphic-layer-logo svg{width:100%;height:100%;fill:currentColor}
.graphic-layer-text span{display:block;max-width:100%;overflow-wrap:normal;word-break:normal;hyphens:none}
`;

export const graphicTimeline = `
  // Shrink text that still does not fit its box once drawn, instead of breaking a word or clipping it.
  const shrinkToFit = (element, box) => {
    let size = parseFloat(getComputedStyle(element).fontSize);
    for (let step = 0; step < 14 && box.clientWidth && (element.scrollWidth > box.clientWidth + 1 || element.scrollHeight > box.clientHeight + 1); step++) {
      size *= 0.92;
      element.style.fontSize = size + "px";
    }
  };
  for (const span of document.querySelectorAll(".graphic-layer-text span")) shrinkToFit(span, span.parentElement);
  for (const card of document.querySelectorAll(".graphic-card")) shrinkToFit(card, card.parentElement);
  for (const graphic of document.querySelectorAll(".graphic")) {
    const start = Number(graphic.dataset.start);
    const end = start + Number(graphic.dataset.duration);
    const motion = graphic.dataset.motion;
    const content = graphic.querySelector(".graphic-content");
    if (motion !== "none") {
      const from = {opacity:0, scale:motion === "pop" ? 0.90 : 1, y:motion === "slide" ? "0.25em" : 0};
      tl.fromTo(content, from, {opacity:1, scale:1, y:0, duration:0.24, ease:"power3.out", immediateRender:false}, start);
      if (start < openingEnd && motion !== "fade") {
        const items = graphic.querySelectorAll(".graphic-item, .graphic-steps");
        if (items.length) {
          tl.set(items, {opacity:0, y:"0.20em"}, start);
          tl.to(items, {opacity:1, y:0, duration:0.18, stagger:0.055, ease:"power3.out"}, start + 0.045);
        }
      }
      tl.to(content, {opacity:0, duration:0.14, ease:"power2.in"}, end - 0.14);
    }
    for (const layer of graphic.querySelectorAll(".graphic-layer")) {
      const at = Number(layer.dataset.on);
      if (motion === "none") tl.set(layer, {opacity:1}, at);
      else tl.fromTo(layer, {opacity:0, scale:motion === "pop" ? 0.92 : 1}, {opacity:1, scale:1, duration:0.20, immediateRender:false}, at);
      for (const { at, ...pose } of JSON.parse(layer.dataset.poses)) {
        if (motion === "none") tl.set(layer, pose, at);
        else tl.to(layer, {...pose, duration:0.20, ease:"power3.out", overwrite:"auto"}, at);
      }
    }
    let active = graphic.querySelector(".current");
    for (const marker of graphic.querySelectorAll(".graphic-step[data-on]:not(.current)")) {
      const at = Number(marker.dataset.on);
      tl.set(active, {backgroundColor:"var(--paper)", color:"var(--ink)"}, at);
      tl.set(marker, {backgroundColor:"var(--accent)", color:"#fffdf9"}, at);
      if (motion !== "none") tl.fromTo(marker, {scale:0.90}, {scale:1, duration:0.18, ease:"power3.out", immediateRender:false}, at);
      active = marker;
    }
  }`;
