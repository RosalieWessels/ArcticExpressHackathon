import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { appUrl } from "@/lib/config";
import { AppError } from "@/lib/http";
import { store } from "@/lib/projects/store";
import type { User } from "@/types";
import { addCredits, getCreditBalance } from "./credits";

const packCredits = 20;
const checkoutResult = z.object({ checkout_url: z.url({ protocol: /^https$/ }) });
const notification = z.object({ eventType: z.string(), object: z.unknown() });
const completedCheckout = z.object({
  request_id: z.string(),
  mode: z.literal("test"),
  status: z.literal("completed"),
  product: z.union([z.string(), z.object({ id: z.string() })]),
  order: z.object({ status: z.literal("paid") }),
});

export async function createCheckout(user: User) {
  const { CREEM_API_KEY: apiKey, CREEM_PRODUCT_ID: productId, CREEM_WEBHOOK_SECRET: secret } = process.env;
  if (!apiKey && !productId && !secret) {
    await addCredits(user.id, packCredits);
    return { mode: "mock" as const, ...(await getCreditBalance(user)) };
  }
  if (!apiKey || !productId || !secret) throw new AppError(503, "Creem test checkout is partially configured.");
  const requestId = randomUUID();
  await store().saveCheckout(requestId, { userId: user.id, productId, credited: false });
  try {
    const response = await fetch("https://test-api.creem.io/v1/checkouts", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": apiKey },
      body: JSON.stringify({ product_id: productId, request_id: requestId, success_url: appUrl("/dashboard") }),
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error();
    return { mode: "test" as const, checkoutUrl: checkoutResult.parse(await response.json()).checkout_url };
  } catch {
    await store().deleteCheckout(requestId);
    throw new AppError(502, "Creem test checkout could not be created.");
  }
}

export async function handleCreemWebhook(request: Request) {
  const secret = process.env.CREEM_WEBHOOK_SECRET;
  if (!secret) throw new AppError(503, "Creem test webhooks are not configured.");
  const signature = request.headers.get("creem-signature") ?? "";
  const raw = await request.text();
  const digest = createHmac("sha256", secret).update(raw).digest();
  if (!/^[a-f0-9]{64}$/i.test(signature) || !timingSafeEqual(digest, Buffer.from(signature, "hex"))) {
    throw new AppError(401, "Invalid Creem signature.");
  }
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    throw new AppError(400, "Invalid webhook JSON.");
  }
  const event = notification.parse(payload);
  if (event.eventType !== "checkout.completed") return;
  const checkout = completedCheckout.safeParse(event.object);
  if (!checkout.success) return;
  const pending = await store().getCheckout(checkout.data.request_id);
  const product = checkout.data.product;
  if (!pending || pending.credited || pending.productId !== (typeof product === "string" ? product : product.id)) return;
  if (await store().claimCheckout(checkout.data.request_id)) await addCredits(pending.userId, packCredits);
}
