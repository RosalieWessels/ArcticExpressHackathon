export const captionOptions = {
  captions: ["active-word", "phrase", "single-word"],
  treatment: ["outline", "soft-shadow", "pill"],
  letterCase: ["natural", "uppercase"],
  motion: ["pop", "fade", "none"],
  layout: ["center", "lower"],
  scale: ["compact", "restrained", "prominent", "oversized"],
  weight: ["medium", "bold", "heavy"],
} as const;

export type CaptionPlan = {
  [Field in keyof typeof captionOptions]: typeof captionOptions[Field][number];
} & {
  color: string;
  background: string;
  accent: string;
  wordsPerLine: number;
  openingLabel: string;
  pictures: { word: string; query: string }[];
};

export const maxStyleReferences = 5;
export const captionColor = /^#[\da-f]{6}$/i;
