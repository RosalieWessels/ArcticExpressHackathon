import { execFile, spawn } from "node:child_process";
import { access, readFile, readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { runtimeHome } from "./runtime.ts";

const exec = promisify(execFile);
const maxBytes = 200 * 1024 * 1024;
const timeoutMs = 3 * 60 * 1000;

/** Runs yt-dlp without a shell. The URL goes after `--`, so it can never be read as an option. */
function download(url: string, folder: string, hosted: boolean) {
  const args = [
    "--ignore-config", "--no-playlist", "--no-progress", "--quiet", "--no-warnings",
    "--max-filesize", String(maxBytes),
    // Prefer a single MP4 with sound; otherwise merge the best MP4 video and audio with ffmpeg.
    "-f", "b[ext=mp4][vcodec!=none][acodec!=none]/bv*[ext=mp4]+ba[ext=m4a]/bv*+ba/b",
    "--merge-output-format", "mp4",
    "--write-info-json",
    "-o", join(folder, "video.%(ext)s"),
  ];
  // Instagram often only serves videos to signed-in viewers. Opt in to reuse a local browser's session.
  if (!hosted && process.env.YT_DLP_COOKIES_FROM_BROWSER) args.push("--cookies-from-browser", process.env.YT_DLP_COOKIES_FROM_BROWSER);
  if (hosted) args.push("--js-runtimes", "node", "--remux-video", "mp4");
  args.push("--", url);

  return new Promise<void>((resolve, reject) => {
    const child = spawn(hosted ? join(runtimeHome, "python/bin/yt-dlp") : process.env.YT_DLP_PATH || "yt-dlp", args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (chunk) => { stderr = (stderr + chunk).slice(-2000); });
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.on("error", (error: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      reject(new Error(error.code === "ENOENT" ? "missing-downloader" : error.message));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(stderr.trim() || `yt-dlp exited with code ${code}`));
    });
  });
}

export function friendlyReferenceError(error: unknown) {
  const detail = error instanceof Error ? error.message : String(error);
  if (detail === "missing-downloader") return "The video downloader is unavailable. Upload the file or try again.";
  if (/rate.limit|429|not a bot/i.test(detail)) {
    return "The platform blocked the server download. Upload the video file to use it as a reference.";
  }
  if (/login|log in|sign in|cookies|private/i.test(detail)) {
    return "This video needs a signed-in viewer or is private. Try another link, or download it and upload the file.";
  }
  if (/File is larger|max-filesize/i.test(detail)) return "This video is larger than 200 MB.";
  return "Couldn't download this link. Check that it opens a single public video.";
}

/** Download one public reference and read its metadata. */
export async function downloadReference(url: string, folder: string, hosted = false) {
  if (hosted) {
    const python = join(runtimeHome, "python/bin/python");
    const downloader = join(runtimeHome, "python/bin/yt-dlp");
    try {
      await access(downloader);
    } catch {
      await exec(python, ["-m", "pip", "install", "--disable-pip-version-check", "yt-dlp[default]"], { timeout: 60_000 })
        .catch(() => { throw new Error("missing-downloader"); });
    }
  }
  await download(url, folder, hosted);
  const video = (await readdir(folder)).find((name) => name.startsWith("video.") && name.endsWith(".mp4"));
  if (!video) throw new Error("No MP4 was produced.");
  const path = join(folder, video);
  if ((await stat(path)).size > maxBytes) throw new Error("File is larger than max-filesize");
  const info = await readFile(join(folder, "video.info.json"), "utf8").then(JSON.parse).catch(() => ({}));
  const title = typeof info.title === "string" && info.title.trim()
    ? info.title.trim().replace(/[\r\n]+/g, " ").slice(0, 100) : undefined;
  return { path, title, durationSeconds: typeof info.duration === "number" && info.duration > 0 ? info.duration : undefined };
}
