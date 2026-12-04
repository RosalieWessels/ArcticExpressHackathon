export const captionOptions = {
  captions: ["active-word", "phrase", "single-word"],
  treatment: ["outline", "soft-shadow", "pill"],
  letterCase: ["natural", "uppercase"],
  motion: ["pop", "fade", "none"],
  layout: ["center", "lower"],
  scale: ["compact", "restrained", "prominent", "oversized"],
  weight: ["medium", "bold", "heavy"],
} as const;

export const graphicMotions = ["pop", "slide", "fade", "none"] as const;
export const openingMotions = ["punch", "glide", "none"] as const;
export const graphicLayerKinds = ["shape", "text", "logo"] as const;
export const graphicLimits = { cues: 16, items: 3, steps: 7, word: 999, label: 30, badge: 8, logo: 24, layers: 12, poses: 4 };

export interface GraphicLayer {
  kind: typeof graphicLayerKinds[number];
  value: string;
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
  color: string;
  revealWord: number;
  poses: { word: number; x: number; y: number; scale: number; opacity: number }[];
}

export interface GraphicCue {
  startWord: number;
  endWord: number;
  items: { logo: string; label: string; badge: string }[];
  stepCount: number;
  stepWords: number[];
  background: string;
  color: string;
  accent: string;
  motion: typeof graphicMotions[number];
  layers?: GraphicLayer[];
}

export type CaptionPlan = {
  [Field in keyof typeof captionOptions]: typeof captionOptions[Field][number];
} & {
  color: string;
  background: string;
  accent: string;
  wordsPerLine: number;
  openingLabel: string;
  openingMotion?: typeof openingMotions[number];
  pictures: PictureCue[];
  graphics?: GraphicCue[];
  /**
   * Transcript word indices where the footage punches in (a quick 1.07x zoom that eases back), to keep the
   * viewer's attention through the video. Missing in plans saved before punch-ins existed: those render none.
   */
  punches?: number[];
  /**
   * B-roll cutaways: the named B-roll clip fills the frame from `startWord` to `endWord` while the voice and
   * captions continue, starting `from` seconds into the clip. Missing in plans saved before B-roll existed.
   */
  cutaways?: Cutaway[];
  /** How photo cards are framed, matched to the references. Missing in older plans: the default frame. */
  pictureStyle?: PictureStyle;
};

export const pictureShadows = ["none", "soft", "strong"] as const;
/** A photo card's frame. Lengths are in pixels at 1080 px wide; the renderer scales them to the video. */
export interface PictureStyle { border: number; borderColor: string; radius: number; shadow: typeof pictureShadows[number]; tilt: number }
export const defaultPictureStyle: PictureStyle = { border: 10, borderColor: "#ffffff", radius: 28, shadow: "strong", tilt: 4 };

export interface Cutaway { clip: string; startWord: number; endWord: number; from: number }
export interface PictureCue { word: string; query: string; assetId?: string; at?: number }

export const maxStyleReferences = 5;
export const maxOverlayImages = 8;
export const maxOverlayImageBytes = 12 * 1024 * 1024;
/** Photo pop-ups per edit. Shared with the callback validation in lib/schemas.ts. */
export const maxPictures = 10;
/** Punch-ins per edit, shared with the callback validation in lib/schemas.ts. */
export const maxPunches = 20;
/** B-roll clips sent with one edit, and cutaways per edit. Shared with the callback validation in lib/schemas.ts. */
export const maxBrollClips = 6;
export const maxCutaways = 12;
export const captionColor = /^#[\da-f]{6}$/i;
