import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { appUrl } from "@/lib/config";
import { AppError } from "@/lib/http";
import { store } from "@/lib/projects/store";
import type { CheckoutSource, CreditCheckout, User } from "@/types";
import { creditPacks, describePack, findPack, packExternalId, type CreditPack, type CreditPackId } from "./catalog";
import {
  checkoutEntity, CreemApiError, creemMode, creemRequest, productList, referenceId, refundEntity, type CreemCheckout,
} from "./client";
import { estimateCost, getCreditBalance, grantCredits, listCreditTransactions, revokeCredits } from "./credits";
import { grantStyleLicense, revokeStyleLicense } from "./styles";

const signatureToleranceSeconds = 5 * 60;
const createdCheckout = z.object({ id: z.string(), checkout_url: z.url({ protocol: /^https$/ }) }).loose();
const webhookEnvelope = z.object({
  id: z.string().optional(),
  eventType: z.string().optional(),
  type: z.string().optional(),
  object: z.unknown().optional(),
  data: z.unknown().optional(),
}).loose();

/* ---------- Catalog ---------- */

const productIds = new Map<CreditPackId, string>();

/** Finds the Creem test product created for a pack by `npm run creem:setup`, by its external ID. */
async function resolveProductId(pack: CreditPack) {
  const cached = productIds.get(pack.id);
  if (cached) return cached;
  const externalId = packExternalId(pack);
  const { items } = await creem(() => creemRequest("/v1/products/search", productList, { query: { external_id: externalId, page_size: 10 } }));
  const product = items.find((item) => item.external_id === externalId && item.status === "active");
  if (!product) throw new AppError(503, `The Creem test product for the ${pack.name} is missing. Run npm run creem:setup.`);
  productIds.set(pack.id, product.id);
  return product.id;
}

/** Maps Creem API failures to app errors without leaking provider details to clients. */
async function creem<T>(call: () => Promise<T>, badRequest = "Creem could not complete the request.") {
  try {
    return await call();
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (error instanceof CreemApiError) {
      console.error(error.message);
      if (error.status === 401 || error.status === 403) throw new AppError(502, "Creem rejected the API key.");
      if (error.status === 400 || error.status === 404) throw new AppError(400, badRequest);
    }
    throw new AppError(502, "Creem is not reachable right now.");
  }
}

export async function getBilling(user: User) {
  const balance = await getCreditBalance(user);
  return {
    mode: creemMode(),
    credits: balance.credits,
    /** "creem" when Creem's customer-credits wallet holds the balance. */
    balanceSource: balance.source,
    editCost: estimateCost().credits,
    packs: creditPacks.map(describePack),
    transactions: listCreditTransactions(user, 8),
  };
}

/* ---------- Checkout ---------- */

function publicCheckout(checkout: CreditCheckout) {
  return {
    requestId: checkout.requestId, kind: checkout.kind, packId: checkout.packId, styleId: checkout.styleId,
    credits: checkout.credits, status: checkout.status, licenseKey: checkout.licenseKey,
    source: checkout.source, checkoutUrl: checkout.status === "pending" ? checkout.checkoutUrl : undefined,
    createdAt: checkout.createdAt,
  };
}

interface CheckoutRequest {
  kind: CreditCheckout["kind"];
  productId: string;
  credits: number;
  packId?: string;
  styleId?: string;
  source: CheckoutSource;
  discountCode?: string;
  metadata: Record<string, string | number>;
}

/**
 * Creates a Creem test checkout and a pending record keyed by our request ID. Used for credit packs
 * and style licenses; `fulfill` completes it once Creem reports the order as paid.
 */
export async function startCreemCheckout(user: User, request: CheckoutRequest) {
  const requestId = randomUUID();
  const now = new Date().toISOString();
  const record: CreditCheckout = {
    requestId, userId: user.id, kind: request.kind, packId: request.packId, styleId: request.styleId,
    productId: request.productId, credits: request.credits, source: request.source, status: "pending",
    createdAt: now, updatedAt: now,
  };
  const { checkouts } = store();
  checkouts.set(requestId, record);
  try {
    const checkout = await creem(() => creemRequest("/v1/checkouts", createdCheckout, {
      method: "POST",
      body: {
        product_id: request.productId,
        request_id: requestId,
        success_url: appUrl(`/dashboard?checkout=${requestId}`),
        discount_code: request.discountCode,
        customer: user.email ? { email: user.email } : undefined,
        metadata: { app: "creator-studio", kind: request.kind, source: request.source, ...request.metadata },
      },
    }), request.discountCode ? "Creem could not create the checkout. Check the discount code." : undefined);
    record.checkoutId = checkout.id;
    record.checkoutUrl = checkout.checkout_url;
  } catch (error) {
    checkouts.delete(requestId);
    throw error;
  }
  return { requestId, checkoutUrl: record.checkoutUrl! };
}

export async function createCheckout(user: User, input: { packId: CreditPackId; discountCode?: string }, source: CheckoutSource) {
  const pack = findPack(input.packId);
  if (creemMode() === "mock") {
    await grantCredits(user.id, "purchase", pack.credits, `${pack.name} (demo mode, no payment)`, `demo:${randomUUID()}`);
    return { mode: "mock" as const, pack: describePack(pack), ...await getCreditBalance(user) };
  }
  const { requestId, checkoutUrl } = await startCreemCheckout(user, {
    kind: "credits", productId: await resolveProductId(pack), credits: pack.credits, packId: pack.id, source,
    discountCode: input.discountCode, metadata: { pack_id: pack.id, credits: pack.credits },
  });
  return { mode: "test" as const, requestId, checkoutUrl, pack: describePack(pack) };
}

/**
 * Completes a paid Creem checkout once: grants a pack's credits or a style license. Both the webhook
 * and the API read-back call this, so whichever arrives first wins and the other is a no-op. If the
 * grant fails, the checkout returns to pending so a retry (webhook redelivery or the next poll) can
 * complete it; grants are idempotent per order.
 */
async function fulfill(record: CreditCheckout, checkout: CreemCheckout) {
  if (record.status !== "pending") return false;
  if (checkout.request_id !== record.requestId || checkout.mode === "prod") return false;
  if (record.checkoutId && checkout.id !== record.checkoutId) return false;
  if (checkout.status !== "completed" || checkout.order?.status !== "paid") return false;
  if (referenceId(checkout.product) !== record.productId) return false;
  record.status = "paid";
  record.checkoutId = checkout.id;
  record.orderId = checkout.order.id;
  // `amount` is the list price; with a discount the customer pays `amount_due`.
  record.amountPaid = checkout.order.amount_paid ?? checkout.order.amount_due ?? checkout.order.amount;
  record.currency = checkout.order.currency;
  record.taxAmount = checkout.order.tax_amount;
  record.updatedAt = new Date().toISOString();
  try {
    if (record.kind === "style") {
      record.licenseKey = (await grantStyleLicense(record, checkout)).licenseKey;
    } else {
      await grantCredits(record.userId, "purchase", record.credits, `${findPack(record.packId!).name} via Creem`, checkout.order.id);
    }
  } catch (error) {
    record.status = "pending";
    throw error;
  }
  return true;
}

function ownedCheckout(user: User, requestId: string) {
  const record = store().checkouts.get(requestId);
  if (!record || record.userId !== user.id) throw new AppError(404, "Checkout not found.");
  return record;
}

/**
 * Reports a checkout's state. While it is pending, this asks Creem's API for the checkout, so credits
 * arrive even when no webhook can reach a local machine.
 */
export async function getCheckoutStatus(user: User, requestId: string) {
  const record = ownedCheckout(user, requestId);
  if (record.status === "pending" && record.checkoutId && creemMode() === "test") {
    try {
      await fulfill(record, await creemRequest("/v1/checkouts", checkoutEntity, { query: { checkout_id: record.checkoutId } }));
    } catch (error) {
      console.error(error instanceof Error ? error.message : "Creem checkout read-back failed.");
    }
  }
  return { ...publicCheckout(record), balance: (await getCreditBalance(user)).credits };
}

/* ---------- Webhooks ---------- */

function sameBytes(a: Buffer, b: Buffer) {
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Accepts both signature formats the Creem SDK verifies: Standard Webhooks (`webhook-id`,
 * `webhook-timestamp`, `webhook-signature` with a base64 `whsec_` key) and the legacy hex HMAC of the
 * raw body in `creem-signature`.
 */
function verifySignature(raw: string, headers: Headers, secret: string) {
  const id = headers.get("webhook-id");
  const timestampHeader = headers.get("webhook-timestamp");
  const standard = headers.get("webhook-signature");
  if (id && timestampHeader && standard) {
    const timestamp = Number(timestampHeader);
    if (!Number.isInteger(timestamp) || Math.abs(Date.now() / 1000 - timestamp) > signatureToleranceSeconds) return false;
    const key = Buffer.from(secret.startsWith("whsec_") ? secret.slice("whsec_".length) : secret, "base64");
    const expected = createHmac("sha256", key).update(`${id}.${timestamp}.${raw}`).digest();
    return standard.split(" ").some((entry) => {
      const [version, signature] = entry.split(",");
      return version === "v1" && !!signature && sameBytes(Buffer.from(signature, "base64"), expected);
    });
  }
  const legacy = (headers.get("creem-signature") ?? headers.get("x-creem-signature") ?? "").trim().replace(/^sha256=/i, "");
  if (!/^[a-f0-9]{64}$/i.test(legacy)) return false;
  return sameBytes(Buffer.from(legacy, "hex"), createHmac("sha256", secret).update(raw).digest());
}

async function applyRefund(refund: z.infer<typeof refundEntity>) {
  const { checkouts, creemEvents } = store();
  if (refund.mode === "prod" || (refund.status && refund.status !== "succeeded")) return;
  const refundKey = `refund:${refund.id}`;
  if (creemEvents.has(refundKey)) return;
  const checkoutId = typeof refund.checkout === "string" ? refund.checkout : refund.checkout?.id;
  const requestId = typeof refund.checkout === "object" ? refund.checkout?.request_id : undefined;
  const orderId = referenceId(refund.order);
  const record = (requestId ? checkouts.get(requestId) : undefined) ?? [...checkouts.values()].find((candidate) =>
    (checkoutId && candidate.checkoutId === checkoutId) || (orderId && candidate.orderId === orderId));
  if (!record || record.status !== "paid") return;

  if (record.kind === "style") {
    creemEvents.add(refundKey);
    record.status = "refunded";
    record.updatedAt = new Date().toISOString();
    revokeStyleLicense(record);
    return;
  }
  const alreadyRefunded = record.creditsRefunded ?? 0;
  const share = refund.refund_amount && record.amountPaid ? Math.min(1, refund.refund_amount / record.amountPaid) : 1;
  const credits = Math.min(record.credits - alreadyRefunded, Math.ceil(record.credits * share));
  if (credits <= 0) return;
  creemEvents.add(refundKey);
  record.creditsRefunded = alreadyRefunded + credits;
  if (record.creditsRefunded >= record.credits) record.status = "refunded";
  record.updatedAt = new Date().toISOString();
  await revokeCredits(record.userId, credits, `Refund of the ${findPack(record.packId!).name}`, refund.id);
}

export async function handleCreemWebhook(request: Request) {
  const secret = process.env.CREEM_WEBHOOK_SECRET;
  if (!secret || creemMode() !== "test") throw new AppError(503, "Creem test webhooks are not configured.");
  const raw = await request.text();
  if (!verifySignature(raw, request.headers, secret)) throw new AppError(401, "Invalid Creem signature.");
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    throw new AppError(400, "Invalid webhook JSON.");
  }
  const envelope = webhookEnvelope.parse(payload);
  const eventType = envelope.eventType ?? envelope.type;
  const object = envelope.object ?? envelope.data;
  const { checkouts, creemEvents } = store();
  if (envelope.id && creemEvents.has(envelope.id)) return;

  if (eventType === "checkout.completed") {
    const checkout = checkoutEntity.safeParse(object);
    const record = checkout.success && checkout.data.request_id ? checkouts.get(checkout.data.request_id) : undefined;
    if (record && checkout.success) await fulfill(record, checkout.data);
  } else if (eventType === "refund.created") {
    const refund = refundEntity.safeParse(object);
    if (refund.success) await applyRefund(refund.data);
  }
  if (envelope.id) creemEvents.add(envelope.id);
}
