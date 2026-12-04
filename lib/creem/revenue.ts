import { z } from "zod";
import { CreemApiError, creemMode, creemRequest, matchesCreemMode } from "./client";

/*
 * Revenue as Creem itself reports it, read live from Creem's transaction search
 * (GET /v1/transactions/search, the SDK's transactions.search). The admin page shows it next to the
 * revenue the app recorded from its own checkouts, so a payment the app never confirmed (no webhook,
 * missed read-back) shows up as a difference.
 */

/** Minor units keyed by currency code. */
type MoneyByCurrency = Record<string, number>;

export interface CreemRevenue {
  /** False when Creem isn't configured (demo mode) or could not be read; `reason` says why. */
  available: boolean;
  reason?: string;
  mode?: "test" | "live";
  /** Amount paid, tax included, for every transaction in the range. */
  gross: MoneyByCurrency;
  tax: MoneyByCurrency;
  refunded: MoneyByCurrency;
  /** Gross minus refunds and chargebacks. */
  net: MoneyByCurrency;
  payments: number;
  refunds: number;
  /** True when the range held more transactions than one read fetches; the totals then undercount. */
  truncated: boolean;
  fetchedAt: string;
}

const transaction = z.object({
  id: z.string(),
  amount_paid: z.number().nullish(),
  tax_amount: z.number().nullish(),
  refunded_amount: z.number().nullish(),
  currency: z.string().nullish(),
  status: z.string().nullish(),
  mode: z.string().nullish(),
  /** Epoch milliseconds. */
  created_at: z.union([z.number(), z.string()]),
}).loose();

const transactionPage = z.object({
  items: z.array(transaction),
  pagination: z.object({ total_pages: z.number().nullish(), next_page: z.number().nullish() }).loose().nullish(),
}).loose();

const pageSize = 50;
/** Up to 2,000 transactions per read; past that the result is marked truncated. Pages are filtered by date, not by order. */
const maxPages = 40;
const cacheMs = 60_000;

const cache = new Map<string, { at: number; value: CreemRevenue }>();

const empty = (reason: string): CreemRevenue => ({
  available: false, reason, gross: {}, tax: {}, refunded: {}, net: {}, payments: 0, refunds: 0, truncated: false, fetchedAt: new Date().toISOString(),
});

const add = (into: MoneyByCurrency, currency: string, amount: number | null | undefined) => {
  if (amount) into[currency] = (into[currency] ?? 0) + amount;
};

const millis = (value: number | string) => (typeof value === "number" ? value : Date.parse(value));

/** Creem's own revenue since `from` (ISO), or all time when `from` is null. Cached for a minute. */
export async function getCreemRevenue(from: string | null): Promise<CreemRevenue> {
  let mode: ReturnType<typeof creemMode>;
  try {
    mode = creemMode();
  } catch {
    return empty("CREEM_API_KEY is not a Creem key.");
  }
  if (mode === "mock") return empty("Creem isn't configured: the app is in demo mode, so there are no Creem payments to compare.");

  const key = `${mode}:${from ?? "all"}`;
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < cacheMs) return cached.value;

  const since = from === null ? -Infinity : Date.parse(from);
  const result: CreemRevenue = {
    available: true, mode, gross: {}, tax: {}, refunded: {}, net: {}, payments: 0, refunds: 0, truncated: false, fetchedAt: new Date().toISOString(),
  };
  try {
    for (let page = 1; page <= maxPages; page += 1) {
      const { items, pagination } = await creemRequest("/v1/transactions/search", transactionPage, { query: { page_number: page, page_size: pageSize } });
      for (const item of items) {
        const createdAt = millis(item.created_at);
        if (Number.isFinite(createdAt) && createdAt < since) continue;
        if (!matchesCreemMode(item.mode)) continue;
        const paid = item.amount_paid ?? 0;
        if (paid <= 0) continue;
        const currency = (item.currency || "EUR").toUpperCase();
        result.payments += 1;
        add(result.gross, currency, paid);
        add(result.tax, currency, item.tax_amount);
        // A chargeback takes the whole payment back even when Creem reports no refunded amount.
        const refunded = item.refunded_amount || (item.status === "chargeback" ? paid : 0);
        if (refunded) { result.refunds += 1; add(result.refunded, currency, refunded); }
      }
      const morePages = pagination?.next_page != null || (pagination?.total_pages ?? 0) > page;
      if (!morePages || items.length === 0) break;
      if (page === maxPages) result.truncated = true;
    }
  } catch (error) {
    if (error instanceof CreemApiError) console.error(error.message);
    else console.error("Creem revenue read failed.");
    const reason = error instanceof CreemApiError && (error.status === 401 || error.status === 403)
      ? "Creem rejected the API key." : "Creem could not be reached right now.";
    return empty(reason);
  }
  for (const [currency, gross] of Object.entries(result.gross)) result.net[currency] = gross - (result.refunded[currency] ?? 0);
  cache.set(key, { at: Date.now(), value: result });
  return result;
}
