import { z } from "zod";
import { AppError } from "@/lib/http";

export type CreemMode = "mock" | "test" | "live";

/**
 * Without any Creem settings the app runs the no-key demo and grants packs immediately. A test key
 * (creem_test_…) uses Creem's test environment; any other Creem key (creem_…) takes real payments.
 * The webhook secret is optional: the app can also confirm a checkout by reading it back from Creem.
 */
export function creemMode(): CreemMode {
  const apiKey = process.env.CREEM_API_KEY;
  if (!apiKey) return "mock";
  if (apiKey.startsWith("creem_test_")) return "test";
  if (!apiKey.startsWith("creem_")) throw new AppError(503, "CREEM_API_KEY must be a Creem API key (creem_… or creem_test_…).");
  return "live";
}

/** Creem's API for the configured key: the test environment, or the live one for real payments. */
export function creemApiBase() {
  return creemMode() === "live" ? "https://api.creem.io" : "https://test-api.creem.io";
}

/**
 * Whether a checkout or refund belongs to this app's Creem environment. Creem marks live objects
 * "prod", so a test payment can never unlock anything in live mode, and the other way round.
 */
export function matchesCreemMode(mode: string | null | undefined) {
  if (!mode) return true;
  return creemMode() === "live" ? mode === "prod" : mode !== "prod";
}

export class CreemApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly traceId?: string,
    /** Machine-readable code when Creem sends one, for example `insufficient_balance`. */
    public readonly code?: string,
    /** Creem's human-readable error message. */
    public readonly detail?: string,
  ) {
    super(`Creem API responded with ${status}${code ? ` ${code}` : ""}${traceId ? ` (trace ${traceId})` : ""}.`);
  }
}

interface CreemRequest {
  method?: "GET" | "POST";
  query?: Record<string, string | number | undefined>;
  body?: unknown;
}

/** Calls Creem's API and validates the response shape. Throws CreemApiError on non-2xx. */
export async function creemRequest<T>(path: string, schema: z.ZodType<T>, { method = "GET", query, body }: CreemRequest = {}) {
  const apiKey = process.env.CREEM_API_KEY;
  if (!apiKey || creemMode() === "mock") throw new AppError(503, "Creem is not configured.");
  const url = new URL(path, creemApiBase());
  for (const [key, value] of Object.entries(query ?? {})) if (value !== undefined) url.searchParams.set(key, String(value));
  const response = await fetch(url, {
    method,
    headers: { Accept: "application/json", "x-api-key": apiKey, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    // Creem answers either { trace_id, message } or { error: { code, message, request_id } }.
    const failure = await response.json().catch(() => undefined) as {
      trace_id?: unknown; message?: unknown; error?: { code?: unknown; message?: unknown; request_id?: unknown } | unknown;
    } | undefined;
    const nested = typeof failure?.error === "object" && failure.error ? failure.error as Record<string, unknown> : {};
    const text = (value: unknown) => typeof value === "string" ? value : undefined;
    throw new CreemApiError(
      response.status,
      text(failure?.trace_id) ?? text(nested.request_id),
      text(nested.code),
      text(nested.message) ?? text(failure?.message),
    );
  }
  return schema.parse(await response.json());
}

const reference = z.union([z.string(), z.object({ id: z.string() }).loose()]);
export const referenceId = (value: z.infer<typeof reference> | null | undefined) =>
  value == null ? undefined : typeof value === "string" ? value : value.id;

export const productEntity = z.object({
  id: z.string(),
  name: z.string(),
  price: z.number(),
  currency: z.string(),
  status: z.string(),
  external_id: z.string().nullish(),
}).loose();

export const productList = z.object({ items: z.array(productEntity) }).loose();

export const orderEntity = z.object({
  id: z.string(),
  status: z.string(),
  amount: z.number().optional(),
  amount_paid: z.number().optional(),
  amount_due: z.number().optional(),
  tax_amount: z.number().optional(),
  currency: z.string().optional(),
}).loose();

/** The fields of a Creem checkout that fulfillment relies on, whether read from the API or a webhook. */
export const checkoutEntity = z.object({
  id: z.string(),
  mode: z.string().optional(),
  status: z.string(),
  request_id: z.string().nullish(),
  checkout_url: z.string().nullish(),
  product: reference,
  order: orderEntity.nullish(),
  metadata: z.record(z.string(), z.unknown()).nullish(),
  license_keys: z.array(z.object({ id: z.string(), key: z.string(), status: z.string().optional() }).loose()).nullish(),
}).loose();

export type CreemCheckout = z.infer<typeof checkoutEntity>;

export const refundEntity = z.object({
  id: z.string(),
  status: z.string().optional(),
  mode: z.string().optional(),
  refund_amount: z.number().optional(),
  checkout: z.union([z.string(), z.object({ id: z.string(), request_id: z.string().nullish() }).loose()]).nullish(),
  order: reference.nullish(),
}).loose();
