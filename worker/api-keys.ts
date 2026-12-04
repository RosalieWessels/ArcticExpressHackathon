/**
 * Several Anthropic API keys for one job. The app sends them as one comma-separated string (lib/anthropic/keys.ts),
 * already rotated to start at a random key. Requests use the first key that has not failed; a key that is rejected,
 * rate limited, overloaded or out of credit hands the request to the next one.
 */
const spent = new Set<string>();

export const keyList = (keys: string) => [...new Set(keys.split(/[\s,]+/).map((key) => key.trim()).filter(Boolean))];

/** Keys in the order to try them: working ones first. */
function ordered(keys: string) {
  const list = keyList(keys);
  return [...list.filter((key) => !spent.has(key)), ...list.filter((key) => spent.has(key))];
}

/** The key to hand to a tool that takes only one (Claude Code). */
export const liveKey = (keys: string) => ordered(keys)[0] ?? "";

/** Stop using a key for the rest of this job. Returns whether another key is left to try. */
export function retireKey(keys: string, key: string) {
  spent.add(key);
  return keyList(keys).some((other) => !spent.has(other));
}

/** Errors that another key might not have. */
export const keyProblem = (status: number, text: string) =>
  status === 401 || status === 403 || status === 429 || status === 529
  || (status === 400 && /credit balance|billing|quota/i.test(text));

/** Same words in a tool's error output (Claude Code). */
export const keyProblemText = (text: string) =>
  /invalid (x-)?api.?key|authentication|credit balance|billing|rate.?limit|overloaded|\b(401|403|429|529)\b/i.test(text);

/**
 * POST to the Anthropic Messages API with the job's keys. Returns the first response that is not a key problem,
 * or the last response when every key failed. The body of a failed response is still readable.
 */
export async function postMessages(keys: string, init: { body: string; headers?: Record<string, string>; signal?: AbortSignal }) {
  const candidates = ordered(keys);
  let last: Response | undefined;
  for (const [index, key] of candidates.entries()) {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST", redirect: "error", signal: init.signal, body: init.body,
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json", ...init.headers },
    });
    if (response.ok) return response;
    const text = await response.text().catch(() => "");
    last = new Response(text, { status: response.status, statusText: response.statusText, headers: response.headers });
    if (!keyProblem(response.status, text) || index === candidates.length - 1) return last;
    // Auth and credit problems last; rate limits and overload pass, but the next key is the faster way on.
    if (response.status !== 429 && response.status !== 529) spent.add(key);
    console.warn(`Anthropic key ${index + 1} of ${candidates.length} failed (${response.status}); trying the next key.`);
  }
  return last!;
}
