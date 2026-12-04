/**
 * Creates Creator Studio's credit packs (and, in test mode, the demo discount code) in Creem.
 * Safe to rerun: products are found by external ID and the discount by its code.
 *
 *   npm run creem:setup
 *
 * Reads CREEM_API_KEY and optional CREEM_CURRENCY from .env.local. A creem_test_ key sets up the test
 * store; a live key (creem_…) sets up the products real customers buy.
 */
import { z } from "zod";
import { creditPacks, demoDiscountCode, packCurrency, packExternalId } from "../lib/creem/catalog";
import { CreemApiError, creemApiBase, creemMode, creemRequest, productEntity, productList } from "../lib/creem/client";

const discountEntity = z.object({ id: z.string(), code: z.string(), status: z.string().optional() }).loose();
async function ensureProduct(pack: typeof creditPacks[number]) {
  const externalId = packExternalId(pack);
  const { items } = await creemRequest("/v1/products/search", productList, { query: { external_id: externalId, page_size: 10 } });
  const existing = items.find((item) => item.external_id === externalId && item.status === "active");
  if (existing) {
    console.log(`✓ ${pack.name}: ${existing.id} (exists)`);
    return existing.id;
  }
  const product = await creemRequest("/v1/products", productEntity, {
    method: "POST",
    body: {
      name: `Creator Studio ${pack.name}`,
      description: `${pack.credits} production credits. ${pack.description}`,
      price: pack.price,
      currency: packCurrency(),
      billing_type: "onetime",
      tax_mode: "inclusive",
      tax_category: "saas",
      external_id: externalId,
      metadata: { app: "creator-studio", pack_id: pack.id, credits: pack.credits },
    },
  });
  console.log(`+ ${pack.name}: ${product.id} (created)`);
  return product.id;
}

async function ensureDiscount(productIds: string[]) {
  try {
    const existing = await creemRequest("/v1/discounts", discountEntity, { query: { discount_code: demoDiscountCode } });
    console.log(`✓ Discount ${existing.code}: ${existing.id} (exists)`);
    return;
  } catch (error) {
    if (!(error instanceof CreemApiError && error.status === 404)) throw error;
  }
  const discount = await creemRequest("/v1/discounts", discountEntity, {
    method: "POST",
    body: {
      name: "Arctic Express 25% off",
      code: demoDiscountCode,
      type: "percentage",
      percentage: 25,
      duration: "once",
      applies_to_products: productIds,
    },
  });
  console.log(`+ Discount ${discount.code}: ${discount.id} (created)`);
}

async function main() {
  const apiKey = process.env.CREEM_API_KEY;
  if (!apiKey?.startsWith("creem_")) throw new Error("Set CREEM_API_KEY in .env.local to a Creem API key (creem_test_… or creem_…).");
  const mode = creemMode();
  console.log(`Creem ${mode === "live" ? "LIVE" : "test"} API: ${creemApiBase()} · currency ${packCurrency()}`);
  const productIds = [];
  for (const pack of creditPacks) productIds.push(await ensureProduct(pack));
  // The demo code is public in this repository, so it is only created in the test store.
  if (mode !== "live") await ensureDiscount(productIds);
  console.log("\nDone. Restart `npm run dev` so the app picks up the products.");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
