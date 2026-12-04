import Anthropic from "@anthropic-ai/sdk";

/**
 * The Anthropic API keys this deployment may use: `ANTHROPIC_API_KEYS` (separated by commas, spaces or new lines)
 * plus `ANTHROPIC_API_KEY`. Keep `ANTHROPIC_API_KEY` to a single key: the SDK also reads it on its own.
 */
export function anthropicKeys() {
  const keys = `${process.env.ANTHROPIC_API_KEYS ?? ""},${process.env.ANTHROPIC_API_KEY ?? ""}`
    .split(/[\s,]+/).map((key) => key.trim()).filter(Boolean);
  return [...new Set(keys)];
}

export const hasAnthropicKey = () => anthropicKeys().length > 0;

/** Every key, starting at a random one, so concurrent jobs spread across the keys. */
export function rotatedKeys() {
  const keys = anthropicKeys();
  const start = Math.floor(Math.random() * keys.length);
  return [...keys.slice(start), ...keys.slice(0, start)];
}

/**
 * The key list for a Boat worker, as one comma-separated string. The worker tries them in order and moves on when
 * a key is rejected, rate limited or out of credit (worker/api-keys.ts).
 */
export function workerKeys() {
  const keys = rotatedKeys();
  return keys.length ? keys.join(",") : undefined;
}

/** An SDK client on one of the keys, picked at random per call. */
export function anthropicClient(options: ConstructorParameters<typeof Anthropic>[0] = {}) {
  return new Anthropic({ ...options, apiKey: rotatedKeys()[0] });
}
