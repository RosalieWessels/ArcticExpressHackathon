/**
 * Readability gate for creative edits, built on `hyperframes check`: text blocks that overlap each other (stacked
 * captions, a headline over another label) and text without enough contrast against what is behind it (a headline
 * printed over a photo), plus a script that fails in the browser. A failing script is the worst case: no animation
 * runs, so HyperFrames renders the page as it stands, with every caption chunk, photo and label on screen at once for
 * the whole video, and the layout pass still reports nothing because it only sees the static page. Used by the worker after Claude Code finishes, and by Claude Code itself as `bin/check`:
 *   node layout-check.ts <duration>     (run in the workspace; prints the findings, exit 1 when any block)
 */
import { execFile } from "node:child_process";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

const exec = promisify(execFile);

export interface LayoutCommand { file: string; args: string[]; env: Record<string, string> }

export interface LayoutFinding {
  code: string;
  severity: string;
  selector: string;
  other?: string;
  text?: string;
  message: string;
  /** Seconds where it was seen. */
  times: number[];
  heldMs?: number;
}

/** Findings that make text unreadable or cover a face. */
const blockingCodes = new Set(["content_overlap", "contrast_aa_failure"]);
const faceOverlapCode = "text_over_face";
/** Findings that mean the composition's script does not run: nothing animates. */
const scriptCodes = new Set(["page_error", "invalid_inline_script_syntax"]);
/** Local files the page asks for and cannot load (an image or font that will be missing from the video). */
const missingCodes = new Set(["http_error", "request_failed"]);

type RawFinding = {
  code?: string; severity?: string; selector?: string; containerSelector?: string; text?: string; message?: string;
  time?: number; times?: number[]; heldMs?: number;
};
type CheckSection = {
  findings?: RawFinding[];
  truncated?: boolean;
  faceCheck?: { ran: boolean; reason?: string; unreadVideos?: number; unreadTimes?: number };
};

/** Runs `hyperframes check` over the whole composition, sampling about every 0.33 s so caption chunks are covered. */
export async function layoutCheck(workspace: string, command: LayoutCommand, duration: number) {
  const samples = Math.min(240, Math.max(9, Math.ceil(duration * 3)));
  const args = [...command.args, "check", "--json", "--no-cache", "--no-craft", "--samples", String(samples), "--budget", "150s", "--max-issues", "200"];
  const stdout = await exec(command.file, args, {
    cwd: workspace, timeout: 200_000, maxBuffer: 32 * 1024 * 1024,
    env: { ...process.env, DO_NOT_TRACK: "1", HYPERFRAMES_NO_TELEMETRY: "1", HYPERFRAMES_EXTRACT_CACHE_DIR: join(workspace, ".hf-cache"), ...command.env },
  }).then(({ stdout }) => stdout, (error: { stdout?: string; message?: string }) => {
    // check exits non-zero when it finds errors; its JSON report is still on stdout.
    if (error.stdout?.trim().startsWith("{")) return error.stdout;
    throw new Error(`hyperframes check could not run: ${(error.message ?? "").slice(0, 300)}`);
  });
  const report = JSON.parse(stdout.slice(stdout.indexOf("{"))) as Partial<Record<"lint" | "runtime" | "layout" | "contrast", CheckSection>>;
  if (!report.layout?.findings || report.layout.truncated) throw new Error("HyperFrames returned an incomplete layout report.");
  const findings: LayoutFinding[] = [];
  for (const section of ["lint", "runtime", "layout", "contrast"] as const) {
    const part = report[section];
    for (const raw of part?.findings ?? []) {
      if (!raw.code) continue;
      const scriptFailure = scriptCodes.has(raw.code);
      if (!raw.selector && !scriptFailure) continue;
      // From lint and the runtime pass, only a failing script or a missing file matters here.
      if ((section === "lint" || section === "runtime") && !scriptFailure && !(section === "runtime" && missingCodes.has(raw.code) && !/favicon/i.test(raw.message ?? ""))) continue;
      findings.push({
        code: raw.code, severity: raw.severity ?? "info", selector: raw.selector ?? "composition", other: raw.containerSelector,
        text: raw.text?.slice(0, 60), message: (raw.message ?? "").slice(0, 200),
        times: (raw.times ?? (raw.time === undefined ? [] : [raw.time])).map((time) => Math.round(time * 100) / 100),
        heldMs: raw.heldMs,
      });
    }
  }
  // An overlap that only lasts a crossfade (under 0.2 s) is a transition, not a readability problem.
  const script = findings.filter((finding) => scriptCodes.has(finding.code));
  const missing = findings.filter((finding) => missingCodes.has(finding.code));
  // HyperFrames reports text over a face at info severity. Studio treats it as a placement defect.
  const faceOverlaps = findings.filter((finding) => finding.code === faceOverlapCode);
  const blocking = [...script, ...missing, ...faceOverlaps, ...findings.filter((finding) => blockingCodes.has(finding.code) && finding.severity === "error"
    && !(finding.code === "content_overlap" && finding.heldMs !== undefined && finding.heldMs < 200))];
  const advice = findings.filter((finding) => !blocking.includes(finding) && finding.code === "outside_safe_zone");
  const faceCheck = report.layout?.faceCheck;
  const faceCheckComplete = faceCheck?.ran === true && !faceCheck.unreadVideos && !faceCheck.unreadTimes;
  return {
    blocking, advice, scriptFails: script.length > 0, faceOverlaps: faceOverlaps.length,
    textOverlaps: blocking.filter((finding) => finding.code === "content_overlap").length,
    faceCheckComplete, faceCheckReason: faceCheck?.reason,
  };
}

const span = (times: number[]) => times.length ? (times.length === 1 ? `at ${times[0]} s` : `${times[0]}–${times[times.length - 1]} s`) : "";

/** One line per finding, for Claude Code and the Boat log. */
export function describeFindings(findings: LayoutFinding[]) {
  return findings.map((finding) => {
    if (scriptCodes.has(finding.code)) return `- The page's script fails: ${finding.message}. No animation runs, so every caption, photo and label shows at once for the whole video. Fix this first.`;
    if (missingCodes.has(finding.code)) return `- A file the page uses cannot be loaded: ${finding.message}.`;
    const what = finding.code === "content_overlap" ? `text overlaps ${finding.other ?? "another text block"}`
      : finding.code === "contrast_aa_failure" ? `text is hard to read against what is behind it (${finding.message})`
      : finding.message;
    return `- ${finding.selector}${finding.text ? ` "${finding.text}"` : ""}: ${what}, ${span(finding.times)}`;
  }).join("\n");
}

// `bin/check` in a creative edit's workspace.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const duration = Number(process.argv[2]) || 30;
  const { blocking, advice } = await layoutCheck(process.cwd(), { file: join(process.cwd(), "bin", "hf"), args: [], env: {} }, duration);
  if (!blocking.length) console.log("No script errors, missing files, unreadable text, or text overlapping other text or a detected face.");
  else console.log(`${blocking.length} problem${blocking.length === 1 ? "" : "s"} to fix:\n${describeFindings(blocking)}`);
  if (advice.length) console.log(`\nAlso outside a platform safe area (fix if it is important text):\n${describeFindings(advice.slice(0, 15))}`);
  process.exit(blocking.length ? 1 : 0);
}
