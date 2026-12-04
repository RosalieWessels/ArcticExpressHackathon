import { randomUUID } from "node:crypto";
import { z } from "zod";
import { AppError } from "@/lib/http";
import { demoStyleId, store } from "@/lib/projects/store";
import type { CheckoutSource, CreativeProfile, CreditCheckout, StyleLicense, StylePayout, User } from "@/types";
import { packCurrency } from "./catalog";
import { creemApiBase, CreemApiError, creemMode, creemRequest, productEntity, productList, type CreemCheckout } from "./client";
import { startCreemCheckout } from "./index";

/*
 * Style marketplace: creators sell one-time licenses for their creative profiles ("styles").
 * Each listed style is a Creem product with a licenseKey feature and a product split that pays the
 * author `sharePercent` of every sale. Splits never appear in checkout, order or webhook payloads, so
 * author earnings shown here are estimates; real payouts are only visible in the Creem dashboard.
 */

/** Public view of a style for the marketplace and MCP. */
export interface StyleView {
  id: string;
  name: string;
  description: string;
  traits: string[];
  authorName: string;
  price: number;
  currency: string;
  sharePercent: number;
  /** True when the current user is the author or holds a license. */
  unlocked: boolean;
  isAuthor: boolean;
  licenseKey?: string;
  /** "active": split live in Creem; "pending": invite not accepted yet; "not_configured": no payout recipient. */
  splitStatus: "active" | "pending" | "not_configured";
  /** Payout recipient, only shown to the author. */
  payout?: StylePayout | null;
  publishedAt: string;
}

type SplitStatus = StyleView["splitStatus"];
type ListedProfile = CreativeProfile & { listing: NonNullable<CreativeProfile["listing"]> };

/** Creem's platform fee: 3.9% + 40 minor units of the order total, tax included. */
const platformFeeRate = 0.039;
const platformFeeFixed = 40;
/** Creem's 2% split fee, taken from the net before the shares are calculated. */
const splitFee = 0.02;
const splitCacheMs = 60_000;

export const styleExternalId = (profileId: string) => `creator-studio-style-${profileId}`;

/**
 * Estimated author share in minor units, the way Creem computes a split: amount paid minus tax and
 * Creem's platform fee (3.9% + 40 of the total), minus the 2% split fee, times the share.
 * A €9.00 sale with €1.56 VAT and a 70% share gives €4.59.
 */
export function estimateAuthorShare(amountPaid: number, taxAmount: number, sharePercent: number) {
  const platformFee = Math.round(amountPaid * platformFeeRate) + platformFeeFixed;
  const net = Math.max(0, amountPaid - taxAmount - platformFee);
  return Math.round(net * (1 - splitFee) * sharePercent / 100);
}

function formatPrice(price: number, currency: string) {
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency }).format(price / 100);
  } catch {
    return `${(price / 100).toFixed(2)} ${currency}`;
  }
}

function safeMode() {
  try {
    return creemMode();
  } catch {
    return "mock" as const;
  }
}

const isListed = (profile: CreativeProfile | undefined): profile is ListedProfile => !!profile?.listing;
const authorOf = (profile: CreativeProfile) => profile.authorName ?? "an independent creator";

async function listedStyle(styleId: string) {
  const profile = await store().getProfile(styleId);
  if (!isListed(profile)) throw new AppError(404, "Style not found.");
  return profile;
}

/** The demo style's author is paid to CREEM_DEMO_AUTHOR_STORE_ID until a payout is published. */
function effectivePayout(profile: ListedProfile): StylePayout | null {
  if (profile.listing.payout) return profile.listing.payout;
  const demoStore = process.env.CREEM_DEMO_AUTHOR_STORE_ID?.trim();
  return profile.id === demoStyleId && demoStore ? { type: "store", reference: demoStore } : null;
}

async function activeLicense(userId: string, profileId: string) {
  return (await store().listStyleLicenses({ userId, profileId })).find((license) => !license.revokedAt);
}

/* ---------- Creem helpers (local: need DELETE and Creem's error message) ---------- */

const splitRecipient = z.object({
  recipient_type: z.string(),
  recipient_reference: z.string(),
  amount: z.number(),
  enabled: z.boolean().optional(),
  invite_status: z.string().nullish(),
}).loose();

const splitEntity = z.object({
  id: z.string(),
  enabled: z.boolean().optional(),
  type: z.string().optional(),
  type_reference: z.unknown().optional(),
  recipients: z.array(splitRecipient).optional(),
}).loose();

const splitPage = z.object({
  items: z.array(splitEntity),
  pagination: z.object({ next_page: z.number().nullish() }).loose().optional(),
}).loose();

type CreemSplit = z.infer<typeof splitEntity>;

const splitProductId = (split: CreemSplit) => {
  const ref = split.type_reference;
  if (typeof ref === "string") return ref;
  if (ref && typeof ref === "object" && "id" in ref && typeof ref.id === "string") return ref.id;
  return undefined;
};

/** POST or DELETE against Creem's API; a 400 becomes AppError(400) with Creem's own message. */
async function creemWrite<T>(path: string, schema: z.ZodType<T>, method: "POST" | "DELETE", body?: unknown): Promise<T> {
  const apiKey = process.env.CREEM_API_KEY;
  if (!apiKey || creemMode() === "mock") throw new AppError(503, "Creem is not configured.");
  let response: Response;
  try {
    response = await fetch(new URL(path, creemApiBase()), {
      method,
      headers: { Accept: "application/json", "x-api-key": apiKey, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new AppError(502, "Creem is not reachable right now.");
  }
  const text = await response.text();
  let payload: unknown;
  try {
    payload = text ? JSON.parse(text) : undefined;
  } catch {
    payload = undefined;
  }
  if (!response.ok) {
    const failure = (payload ?? {}) as { message?: unknown; trace_id?: unknown };
    const message = Array.isArray(failure.message) ? failure.message.filter((part) => typeof part === "string").join(" ")
      : typeof failure.message === "string" ? failure.message : "";
    console.error(`Creem ${method} ${path} responded with ${response.status}${typeof failure.trace_id === "string" ? ` (trace ${failure.trace_id})` : ""}.`);
    if (response.status === 401 || response.status === 403) throw new AppError(502, "Creem rejected the API key.");
    if (response.status === 400 || response.status === 404 || response.status === 409 || response.status === 422) {
      throw new AppError(400, message || "Creem could not complete the request.");
    }
    throw new AppError(502, "Creem could not complete the request.");
  }
  return schema.parse(payload);
}

/** Maps read failures to app errors. */
async function creemRead<T>(call: () => Promise<T>) {
  try {
    return await call();
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (error instanceof CreemApiError) {
      console.error(error.message);
      if (error.status === 401 || error.status === 403) throw new AppError(502, "Creem rejected the API key.");
    }
    throw new AppError(502, "Creem is not reachable right now.");
  }
}

/* ---------- Products ---------- */

const productIds = new Map<string, string>();

async function findStyleProduct(profile: ListedProfile) {
  const externalId = styleExternalId(profile.id);
  const { items } = await creemRead(() => creemRequest("/v1/products/search", productList, { query: { external_id: externalId, page_size: 10 } }));
  return items.find((item) => item.external_id === externalId && item.status === "active"
    && item.price === profile.listing.price && item.currency.toUpperCase() === profile.listing.currency.toUpperCase());
}

/** The Creem product that sells a listed style, found by external ID and price. */
async function resolveStyleProductId(profile: ListedProfile) {
  const cached = profile.listing.creemProductId ?? productIds.get(profile.id);
  if (cached) return cached;
  const product = await findStyleProduct(profile);
  if (!product) throw new AppError(503, `The Creem product for the style "${profile.name}" is missing. Run npm run creem:setup or publish the style again.`);
  productIds.set(profile.id, product.id);
  return product.id;
}

async function ensureStyleProduct(profile: ListedProfile) {
  const existing = await findStyleProduct(profile);
  if (existing) return existing.id;
  const product = await creemWrite("/v1/products", productEntity, "POST", {
    name: `Style license: ${profile.name}`,
    description: `Use ${authorOf(profile)}'s ${profile.name} editing style in Creator Studio.`,
    price: profile.listing.price,
    currency: profile.listing.currency,
    billing_type: "onetime",
    tax_mode: "inclusive",
    tax_category: "saas",
    external_id: styleExternalId(profile.id),
    metadata: { app: "creator-studio", kind: "style", style_id: profile.id },
    features: [{ type: "licenseKey", description: "Style license key", license_key: { activation_limit: null, expiry: null } }],
  });
  return product.id;
}

/* ---------- Splits ---------- */

let splitCache: { at: number; splits: CreemSplit[] } | undefined;
let splitRefresh: Promise<void> | undefined;

async function listAllSplits() {
  const splits: CreemSplit[] = [];
  for (let page = 1; page <= 10; page += 1) {
    const result = await creemRead(() => creemRequest("/v1/splits", splitPage, { query: { page_number: page, page_size: 50 } }));
    splits.push(...result.items);
    if (!result.pagination?.next_page || result.items.length === 0) break;
  }
  return splits;
}

const productSplits = (splits: CreemSplit[], productId: string) =>
  splits.filter((split) => split.type === "product" && splitProductId(split) === productId);

const splitState = (split: CreemSplit): SplitStatus =>
  split.enabled !== false && !split.recipients?.some((recipient) => recipient.enabled === false) ? "active" : "pending";

/**
 * Refreshes the cached Creem split list (at most once a minute) so listStyles and listStyleEarnings
 * can report split status synchronously. Never throws; on failure statuses fall back to the listing.
 */
export async function refreshStyleSplits(): Promise<void> {
  if (safeMode() === "mock") return;
  if (splitCache && Date.now() - splitCache.at < splitCacheMs) return;
  splitRefresh ??= (async () => {
    try {
      for (const profile of await store().listListedProfiles()) {
        if (isListed(profile) && !profile.listing.creemProductId && !productIds.has(profile.id)) {
          await resolveStyleProductId(profile).catch(() => undefined);
        }
      }
      splitCache = { at: Date.now(), splits: await listAllSplits() };
    } catch (error) {
      console.error(error instanceof Error ? error.message : "Creem split lookup failed.");
      splitCache = undefined;
    } finally {
      splitRefresh = undefined;
    }
  })();
  await splitRefresh;
}

function splitStatus(profile: ListedProfile): SplitStatus {
  const payout = effectivePayout(profile);
  if (safeMode() === "mock") {
    // Demo mode has no Creem split; report what the configured payout would give.
    return payout ? (payout.type === "email" ? "pending" : "active") : "not_configured";
  }
  const productId = profile.listing.creemProductId ?? productIds.get(profile.id);
  if (splitCache && productId) {
    const split = productSplits(splitCache.splits, productId)[0];
    return split ? splitState(split) : "not_configured";
  }
  if (profile.listing.splitId) return profile.listing.splitEnabled ? "active" : "pending";
  return "not_configured";
}

const recipientMatches = (split: CreemSplit, payout: StylePayout, sharePercent: number) =>
  split.recipients?.length === 1
  && split.recipients[0].recipient_type === payout.type
  && split.recipients[0].recipient_reference.toLowerCase() === payout.reference.toLowerCase()
  && split.recipients[0].amount === sharePercent;

/**
 * Makes the product's Creem split pay `sharePercent` to `payout`. Creem has no split update, so a
 * changed share or recipient deletes the old split and creates a new one.
 */
async function syncSplit(profile: ListedProfile, productId: string): Promise<{ splitId?: string; splitEnabled: boolean }> {
  const { payout, sharePercent } = profile.listing;
  const existing = productSplits(await listAllSplits(), productId);
  const keep = payout ? existing.find((split) => recipientMatches(split, payout, sharePercent)) : undefined;
  for (const split of existing) {
    if (split !== keep) await creemWrite(`/v1/splits/${encodeURIComponent(split.id)}`, z.unknown(), "DELETE");
  }
  if (!payout) return { splitEnabled: false };
  if (keep) return { splitId: keep.id, splitEnabled: splitState(keep) === "active" };
  const created = await creemWrite("/v1/splits", splitEntity, "POST", {
    description: `${profile.name} by ${authorOf(profile)}: ${sharePercent}% to the author`,
    type: "product",
    type_reference: productId,
    recipients: [{ recipient_type: payout.type, recipient_reference: payout.reference, amount: sharePercent }],
  });
  return { splitId: created.id, splitEnabled: splitState(created) === "active" };
}

/* ---------- Views and access ---------- */

/** `license` is the user's active license for this style, if any. */
function toView(user: User, profile: ListedProfile, license: StyleLicense | undefined): StyleView {
  const isAuthor = profile.ownerId === user.id;
  return {
    id: profile.id,
    name: profile.name,
    description: profile.description,
    traits: profile.traits,
    authorName: authorOf(profile),
    price: profile.listing.price,
    currency: profile.listing.currency,
    sharePercent: profile.listing.sharePercent,
    unlocked: isAuthor || !!license,
    isAuthor,
    licenseKey: license?.licenseKey,
    splitStatus: splitStatus(profile),
    payout: isAuthor ? profile.listing.payout : undefined,
    publishedAt: profile.listing.publishedAt,
  };
}

/** All listed styles. Call `refreshStyleSplits()` first for fresh Creem split status. */
export async function listStyles(user: User): Promise<StyleView[]> {
  const [profiles, licenses] = await Promise.all([store().listListedProfiles(), store().listStyleLicenses({ userId: user.id })]);
  return profiles.filter(isListed)
    .sort((a, b) => b.listing.publishedAt.localeCompare(a.listing.publishedAt))
    .map((profile) => toView(user, profile, licenses.find((license) => license.profileId === profile.id && !license.revokedAt)));
}

export async function hasStyleAccess(user: User, profileId: string): Promise<boolean> {
  const profile = await store().getProfile(profileId);
  if (!isListed(profile)) return true;
  return profile.ownerId === user.id || !!await activeLicense(user.id, profileId);
}

/** Throws 402 with an unlock hint when the profile is a listed style the user may not use. */
export async function assertStyleAccess(user: User, profile: CreativeProfile | undefined): Promise<void> {
  if (!isListed(profile) || await hasStyleAccess(user, profile.id)) return;
  throw new AppError(402, `This style is locked: unlock "${profile.name}" by ${authorOf(profile)} for `
    + `${formatPrice(profile.listing.price, profile.listing.currency)}, then start the edit again. styleId: ${profile.id}`);
}

/* ---------- Publishing ---------- */

export async function publishStyle(user: User, profileId: string, input: { price: number; sharePercent: number; payout: StylePayout | null }): Promise<StyleView> {
  const profile = await store().getProfile(profileId);
  if (!profile) throw new AppError(404, "Creative profile not found.");
  if (profile.ownerId !== user.id) throw new AppError(403, "Only the creator of this style can publish it.");
  const previous = profile.listing;
  const draft: ListedProfile = {
    ...profile,
    authorName: profile.authorName ?? user.displayName,
    listing: {
      price: input.price,
      currency: previous?.currency ?? packCurrency(),
      sharePercent: input.sharePercent,
      payout: input.payout,
      publishedAt: previous?.publishedAt ?? new Date().toISOString(),
      splitEnabled: false,
    },
  };

  if (safeMode() !== "mock") {
    splitCache = undefined;
    const productId = await ensureStyleProduct(draft);
    draft.listing.creemProductId = productId;
    try {
      Object.assign(draft.listing, await syncSplit(draft, productId));
    } catch (error) {
      // An old split may already be deleted: keep the listing without a split so the state is truthful.
      if (previous?.splitId) await store().saveProfile({ ...profile, listing: { ...previous, splitId: undefined, splitEnabled: false } });
      throw error;
    }
    productIds.set(profile.id, productId);
  }

  await store().saveProfile(draft);
  return toView(user, draft, undefined);
}

/* ---------- Licenses ---------- */

async function issueLicense(input: Omit<StyleLicense, "id" | "createdAt">) {
  const license: StyleLicense = { ...input, id: randomUUID(), createdAt: new Date().toISOString() };
  await store().saveStyleLicense(license);
  return license;
}

/** Starts a Creem checkout for a style license, or grants it immediately in demo mode. */
export async function createStyleCheckout(user: User, styleId: string, source: CheckoutSource): Promise<
  { mode: "mock"; style: StyleView } | { mode: "test" | "live"; requestId: string; checkoutUrl: string; style: StyleView }
> {
  const profile = await listedStyle(styleId);
  if (profile.ownerId === user.id) throw new AppError(409, "This is your own style; it is already unlocked.");
  if (await activeLicense(user.id, profile.id)) throw new AppError(409, "You already unlocked this style.");
  const { price, currency, sharePercent } = profile.listing;

  if (creemMode() === "mock") {
    const license = await issueLicense({
      userId: user.id, profileId: profile.id, checkoutRequestId: `demo:${randomUUID()}`,
      licenseKey: `DEMO-${randomUUID().slice(0, 8).toUpperCase()}`,
      amountPaid: price, currency, taxAmount: 0, sharePercent, authorShare: estimateAuthorShare(price, 0, sharePercent),
    });
    return { mode: "mock", style: toView(user, profile, license) };
  }

  const productId = await resolveStyleProductId(profile);
  const { requestId, checkoutUrl } = await startCreemCheckout(user, {
    kind: "style", productId, credits: 0, styleId: profile.id, source,
    metadata: { style_id: profile.id, author: authorOf(profile) },
  });
  return { mode: creemMode() as "test" | "live", requestId, checkoutUrl, style: toView(user, profile, undefined) };
}

/** Called once when a style-license checkout is paid. Must be idempotent per checkout. */
export async function grantStyleLicense(record: CreditCheckout, checkout: CreemCheckout): Promise<StyleLicense> {
  const [existing] = await store().listStyleLicenses({ checkoutRequestId: record.requestId });
  if (existing) return existing;
  if (!record.styleId) throw new AppError(500, "Style checkout has no style ID.");
  const sharePercent = (await store().getProfile(record.styleId))?.listing?.sharePercent;
  const amountPaid = record.amountPaid;
  const taxAmount = record.taxAmount ?? 0;
  return issueLicense({
    userId: record.userId,
    profileId: record.styleId,
    checkoutRequestId: record.requestId,
    orderId: record.orderId,
    licenseKey: checkout.license_keys?.[0]?.key,
    amountPaid,
    currency: record.currency,
    taxAmount: record.taxAmount,
    sharePercent,
    authorShare: amountPaid !== undefined && sharePercent !== undefined ? estimateAuthorShare(amountPaid, taxAmount, sharePercent) : undefined,
  });
}

/** Called when a style-license order is refunded. */
export async function revokeStyleLicense(record: CreditCheckout): Promise<void> {
  const revokedAt = new Date().toISOString();
  const licenses = await store().listStyleLicenses({ checkoutRequestId: record.requestId });
  await Promise.all(licenses.filter((license) => !license.revokedAt)
    .map((license) => store().saveStyleLicense({ ...license, revokedAt })));
}

/** Sales of the user's own listed styles with estimated author earnings. Call `refreshStyleSplits()` first. */
export async function listStyleEarnings(user: User): Promise<{
  styles: { id: string; name: string; sales: number; grossPaid: number; estimatedEarnings: number; currency: string; splitStatus: StyleView["splitStatus"] }[];
  note: string;
}> {
  const own = (await store().listListedProfiles()).filter(isListed).filter((profile) => profile.ownerId === user.id);
  const sales = await Promise.all(own.map(async (profile) =>
    (await store().listStyleLicenses({ profileId: profile.id })).filter((license) => !license.revokedAt)));
  const styles = own.map((profile, index) => {
    const sold = sales[index];
    return {
      id: profile.id,
      name: profile.name,
      sales: sold.length,
      grossPaid: sold.reduce((sum, license) => sum + (license.amountPaid ?? 0), 0),
      // Recomputed from the stored payment so older licenses follow the current fee model.
      estimatedEarnings: sold.reduce((sum, license) => sum + (license.amountPaid !== undefined && license.sharePercent !== undefined
        ? estimateAuthorShare(license.amountPaid, license.taxAmount ?? 0, license.sharePercent)
        : license.authorShare ?? 0), 0),
      currency: profile.listing.currency,
      splitStatus: splitStatus(profile),
    };
  });
  return {
    styles,
    note: "Earnings are estimates: amount paid minus tax and Creem's platform fee (3.9% + 40 cents), minus the 2% split fee, times your share. Creem pays splits out; see the Creem dashboard for actual payouts.",
  };
}
