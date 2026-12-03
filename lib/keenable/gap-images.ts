import type { GapAnalysis } from "@/types";

/** How long to wait before asking Keenable again for photos it didn't return. */
export const imageRetryMs = 10 * 60_000;

/**
 * Whether an analysis should look up photos now: never looked up, or looked up a while ago with the creator's or a
 * similar creator's photo still missing. Keenable returns a profile's photo on some reads and not others, so a later
 * try often finds it. Pure, so the page and the server decide the same way.
 */
export function imagesWanted(analysis: GapAnalysis, now = Date.now()) {
  if (analysis.provider !== "keenable") return false;
  if (!analysis.imagesAddedAt) return true;
  const missing = !analysis.profile.image || analysis.peers.some((peer) => !peer.image);
  return missing && now - Date.parse(analysis.imagesAddedAt) >= imageRetryMs;
}
