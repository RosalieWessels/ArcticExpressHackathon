import type { Check } from "@/lib/suggestions/engine";
import { captionReadability, callToAction, unusedBroll } from "./edit";
import { aspect, audioTrack, length, loudness, resolution } from "./format";
import { firstChange, hookTitle, lateSpeech, warmUpOpening } from "./hook";
import { deadAir, speechRate, visualChanges } from "./pacing";

/** Every check a review runs, in no particular order (findings are sorted by severity). Add new checks here. */
export const checks: Check[] = [
  firstChange, hookTitle, lateSpeech, warmUpOpening,
  visualChanges, deadAir, speechRate,
  audioTrack, loudness,
  aspect, resolution,
  length,
  captionReadability, callToAction, unusedBroll,
];
