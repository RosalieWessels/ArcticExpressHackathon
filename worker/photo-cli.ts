/**
 * Claude Code's photo search in a creative edit (`bin/photo` in its workspace):
 *   bin/photo "neural network diagram" [count]
 * Downloads up to `count` (default 4) public-domain or CC0 Wikimedia Commons images for the query into photos/,
 * as PNGs at most 1280 px, and prints each file with its size and Commons title. Claude Code looks at them and picks.
 */
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { downloadPicture, searchPhotos, userAgent } from "./pictures.ts";

const [query = "", countText = "4"] = process.argv.slice(2);
if (!query.trim()) {
  console.error('Usage: bin/photo "search terms" [count]');
  process.exit(2);
}
const count = Math.min(8, Math.max(1, Number.parseInt(countText, 10) || 4));
const directory = join(process.cwd(), "photos");
await mkdir(directory, { recursive: true });
const slug = query.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "photo";
const found = await searchPhotos(query, { limit: count, loose: true }).catch((error: unknown) => {
  console.error(`Search failed: ${error instanceof Error ? error.message : error}`);
  return [];
});
if (!found.length) {
  console.log(`No public-domain or CC0 image found for "${query}". Try other words, or draw it in SVG.`);
  process.exit(0);
}
for (const [index, photo] of found.entries()) {
  const file = `${slug}-${index + 1}.png`;
  try {
    await downloadPicture(photo.url, file, directory, { "user-agent": userAgent });
    console.log(`photos/${file}  ${photo.width}x${photo.height}  ${photo.license}  "${photo.title}"`);
  } catch {
    console.log(`(could not download "${photo.title}")`);
  }
}
