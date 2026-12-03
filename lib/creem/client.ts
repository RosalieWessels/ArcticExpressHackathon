import { z } from "zod";
import { AppError } from "@/lib/http";

/** Creator Studio only talks to Creem's test environment. Live keys are refused. */
export const creemApiBase = "https://test-api.creem.io";

export type CreemMode = "mock" | "test";

/**
 * Without any Creem settings the app runs the no-key demo and grants packs immediately. Once a key
 * is present it must be a test key, and the webhook secret is optional: the app can also confirm a
 * checkout by reading it back from Creem's API.
 */
export function creemMode(): CreemMode {
  const apiKey = process.env.CREEM_API_KEY;
  if (!apiKey) return "mock";
  if (!apiKey.startsWith("creem_test_")) {
    throw new AppError(503, "CREEM_API_KEY must be a Creem test key (creem_test_…). Live keys are not supported.");
  }
  return "test";
}

export class CreemApiError extends Error {
  constructor(public readonly status: number, public readonly traceId?: string) {
    super(`Creem API responded with ${status}${traceId ? ` (trace ${traceId})` : ""}.`);
  }
}

interface CreemRequest {
  method?: "GET" | "POST";
  query?: Record<string, string | number | undefined>;
  body?: unknown;
}

/** Calls Creem's test API and validates the response shape. Throws CreemApiError on non-2xx. */
export async function creemRequest<T>(path: string, schema: z.ZodType<T>, { method = "GET", query, body }: CreemRequest = {}) {
  const apiKey = process.env.CREEM_API_KEY;
  if (!apiKey?.startsWith("creem_test_")) throw new AppError(503, "Creem test mode is not configured.");
  const url = new URL(path, creemApiBase);
  for (const [key, value] of Object.entries(query ?? {})) if (value !== undefined) url.searchParams.set(key, String(value));
  const response = await fetch(url, {
    method,
    headers: { Accept: "application/json", "x-api-key": apiKey, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    const failure = await response.json().catch(() => undefined) as { trace_id?: unknown } | undefined;
    throw new CreemApiError(response.status, typeof failure?.trace_id === "string" ? failure.trace_id : undefined);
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
