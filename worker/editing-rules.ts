// Editing rules shared by every Claude-directed Boat render.
// The prose version for agents is worker/skills/reel-editing.md. Keep both in sync.
// Claude is told these rules in its prompt, and the helpers below enforce the
// geometric ones in code, so a plan that ignores the prompt still renders safely.

/** Appended to the system prompt of every Claude call that directs an edit. */
export const editingRules = `
Editing rules (follow them even when the reference does something else):
- Never cover the speaker's face. Graphics sit in free space around the head or take over the whole frame. No partial overlaps.
- Keep every graphic and caption inside the platform-safe area. Instagram and TikTok UI covers the top header, the right-hand button column and the bottom caption area.
- Captions are always on for speech: readable sans-serif, at most 3 words per line, inside the safe area and clear of the face. Use large bold type and an active-word highlight by default. Follow the brief and references for grouping, emphasis, weight, motion and size.
- Captions must match the spoken words. Do not add words, emoji or punctuation the speaker did not say.
- Graphics are visual, not a second transcript. Do not repeat the caption words as titles.
- Use text only for short labels, names and numbers that matter. Never invent names, numbers, credentials or claims that the footage does not support.
- No emoji in on-screen text. The renderer draws them as empty boxes.
- One accent color and a restrained palette. Motion is quick (0.1-0.3 s) and lands on the word it illustrates.
- Bold and rounded by default: heavy type, chunky filled shapes, pills and rounded corners. No thin lines, hairline dividers, underlines or squiggles.
- Hook in the first two seconds with stacked motion, then change something on screen every 3-5 seconds: a graphic, a photo or a punch-in.
- No background music unless the creator names a song.
`.trim();

export interface SafeArea {
  left: number;
  right: number;
  top: number;
  /** Lowest y for graphics, so they stay above the caption band. */
  graphicsBottom: number;
  /** Lowest y for captions, above the platform's bottom UI. */
  captionsBottom: number;
}

/**
 * The platform-safe area in pixels for a frame. Vertical video uses the
 * Instagram Reels margins measured at 1080x1920 (x 100-930, y >= 250) and
 * scales them. Other aspect ratios keep a 5% margin.
 */
export function safeArea(width: number, height: number): SafeArea {
  if (height > width * 1.3) {
    return {
      left: Math.round(width * 100 / 1080),
      right: Math.round(width * 930 / 1080),
      top: Math.round(height * 250 / 1920),
      graphicsBottom: Math.round(height * 1350 / 1920),
      captionsBottom: Math.round(height * 1600 / 1920),
    };
  }
  return {
    left: Math.round(width * 0.05),
    right: Math.round(width * 0.95),
    top: Math.round(height * 0.06),
    graphicsBottom: Math.round(height * 0.8),
    captionsBottom: Math.round(height * 0.92),
  };
}

/** The most characters that fit on one caption line at this font size (bold sans, about 0.58 em per character). */
export function maxCaptionChars(width: number, height: number, fontPx: number) {
  const area = safeArea(width, height);
  return Math.max(6, Math.floor((area.right - area.left) / (fontPx * 0.58)));
}

const pictographs = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{200D}]/gu;

/** Removes emoji, which the HyperFrames renderer draws as empty boxes. */
export function stripEmoji(text: string) {
  return text.replace(pictographs, "").replace(/\s+/g, " ").trim();
}

/**
 * Cleans one Whisper word for a caption: no emoji and no trailing comma,
 * period, semicolon or colon (Whisper adds them, so "START," would show).
 * Question and exclamation marks stay.
 */
export function captionWord(text: string) {
  return stripEmoji(text).replace(/[,.;:]+$/u, "");
}

/** Groups words into caption lines: at most maxWords words and maxChars characters, and a new line after a pause or a sentence end. */
export function captionLines<T extends { start: number; end: number; text: string; sentenceEnd?: boolean }>(words: T[], maxWords: number, maxChars: number, pause = 0.28) {
  const lines: T[][] = [];
  for (const word of words) {
    const last = lines.at(-1);
    const length = last ? last.map((item) => item.text).join(" ").length + 1 + word.text.length : 0;
    if (!last || last.length >= maxWords || length > maxChars || last.at(-1)!.sentenceEnd || word.start - last.at(-1)!.end > pause) lines.push([word]);
    else last.push(word);
  }
  return lines;
}

export interface Box { x: number; y: number; w: number; h: number }
export interface FaceSample { t: number; box: Box | null }

export function overlaps(a: Box, b: Box) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/**
 * The area the face covers between start and end: the union of every
 * detected box in that window (plus a quarter second either side, since
 * people move), padded for hair and chin. Undefined when no face was seen.
 */
export function faceDuring(samples: FaceSample[], start: number, end: number): Box | undefined {
  const boxes = samples.filter((sample) => sample.t >= start - 0.25 && sample.t <= end + 0.25 && sample.box).map((sample) => sample.box!);
  if (!boxes.length) return undefined;
  const left = Math.min(...boxes.map((box) => box.x));
  const top = Math.min(...boxes.map((box) => box.y));
  const right = Math.max(...boxes.map((box) => box.x + box.w));
  const bottom = Math.max(...boxes.map((box) => box.y + box.h));
  const padX = (right - left) * 0.12;
  const padTop = (bottom - top) * 0.25;
  const padBottom = (bottom - top) * 0.1;
  return { x: left - padX, y: top - padTop, w: right - left + padX * 2, h: bottom - top + padTop + padBottom };
}

/** The first candidate that keeps the face clear, or undefined when every candidate covers it. */
export function firstClear(candidates: Box[], face: Box | undefined) {
  return candidates.find((candidate) => !face || !overlaps(candidate, face));
}
