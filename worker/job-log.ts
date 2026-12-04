/**
 * The edit's log, kept in Firebase Storage. Everything the worker prints (console.log, warn, error) is also recorded
 * here with the seconds since the job started, and uploaded to the job's signed log URL every 30 seconds and when
 * the job ends. A VM that is stopped or runs out of time still leaves the log up to its last upload, so a failed edit
 * can be read later without reaching the Boat.
 */
import { format } from "node:util";

const flushMs = 30_000;
/** The first part of a long log (setup, transcription, the brief) and its latest part are kept; the middle is cut. */
const headBytes = 512 * 1024;
const tailBytes = 4 * 1024 * 1024;

export function startJobLog(uploadUrl: string) {
  const started = Date.now();
  let head = "";
  let tail = "";
  let dropped = 0;
  let changed = false;
  let uploading: Promise<void> = Promise.resolve();
  const record = (level: string, parts: unknown[]) => {
    const seconds = ((Date.now() - started) / 1000).toFixed(1).padStart(7);
    // Signed URLs and API keys never go into the stored log.
    const line = `${seconds}s ${level} ${format(...parts)}\n`
      .replace(/(https?:\/\/[^\s?"'<>]+)\?[^\s"'<>]*/g, "$1?[signed]")
      .replace(/sk-ant-[\w-]{8,}/g, "sk-ant-[key]");
    changed = true;
    if (head.length < headBytes) {
      head += line;
      return;
    }
    tail += line;
    if (tail.length > tailBytes * 1.25) {
      const cut = tail.indexOf("\n", tail.length - tailBytes) + 1;
      dropped += cut;
      tail = tail.slice(cut);
    }
  };
  const original = { log: console.log, info: console.info, warn: console.warn, error: console.error };
  console.log = (...parts: unknown[]) => { record("info ", parts); original.log(...parts); };
  console.info = (...parts: unknown[]) => { record("info ", parts); original.info(...parts); };
  console.warn = (...parts: unknown[]) => { record("WARN ", parts); original.warn(...parts); };
  console.error = (...parts: unknown[]) => { record("ERROR", parts); original.error(...parts); };

  const upload = () => {
    if (!changed) return uploading;
    changed = false;
    const body = head + (dropped ? `\n… ${Math.round(dropped / 1024)} KB of log cut here …\n\n` : "") + tail;
    // One upload at a time, each replacing the last; a failed upload is retried with the next one.
    uploading = uploading.then(() => fetch(uploadUrl, {
      method: "PUT", headers: { "Content-Type": "text/plain" }, body, signal: AbortSignal.timeout(20_000),
    }).then((response) => {
      if (!response.ok) changed = true;
    }, () => {
      changed = true;
    }));
    return uploading;
  };
  const timer = setInterval(upload, flushMs);
  timer.unref();
  return {
    /**
     * Uploads the log and stops recording. Called before the job's last event: the app stops the VM as soon as it
     * hears that the job completed or failed.
     */
    async close() {
      clearInterval(timer);
      Object.assign(console, original);
      await upload();
    },
  };
}
