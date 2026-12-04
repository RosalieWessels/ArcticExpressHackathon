/**
 * Creates Creator Studio's credit packs (and, in test mode, the demo discount code) in Creem.
 * Safe to rerun: products are found by external ID and the discount by its code.
 *
 *   npm run creem:setup
 *
 * Reads CREEM_API_KEY and optional CREEM_CURRENCY from .env.local. A creem_test_ key sets up the test
 * store; a live key (creem_…) sets up the products real customers buy.
 * Also ensures the seeded marketplace style's product and, when CREEM_DEMO_AUTHOR_STORE_ID is set,
 * the product split that pays its author.
 */
import { z } from "zod";
import { creditPacks, demoDiscountCode, packCurrency, packExternalId } from "../lib/creem/catalog";
import { CreemApiError, creemApiBase, creemMode, creemRequest, productEntity, productList } from "../lib/creem/client";

const discountEntity = z.object({ id: z.string(), code: z.string(), status: z.string().optional() }).loose();
const splitEntity = z.object({
  id: z.string(),
  enabled: z.boolean().optional(),
  type: z.string().optional(),
  type_reference: z.unknown().optional(),
  recipients: z.array(z.object({ recipient_type: z.string(), recipient_reference: z.string(), amount: z.number() }).loose()).optional(),
}).loose();
const splitPage = z.object({ items: z.array(splitEntity), pagination: z.object({ next_page: z.number().nullish() }).loose().optional() }).loose();

/** Mirrors the seeded style in lib/projects/store.ts and styleExternalId in lib/creem/styles.ts. */
const demoStyle = {
  id: "arctic-cold-open",
  externalId: "creator-studio-style-arctic-cold-open",
  name: "Arctic Cold Open",
  author: "Mira Lind",
  price: 900,
  currency: "EUR",
  sharePercent: 70,
};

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

async function ensureDemoStyleProduct() {
  const { items } = await creemRequest("/v1/products/search", productList, { query: { external_id: demoStyle.externalId, page_size: 10 } });
  const existing = items.find((item) => item.external_id === demoStyle.externalId && item.status === "active" && item.price === demoStyle.price);
  if (existing) {
    console.log(`✓ Style ${demoStyle.name}: ${existing.id} (exists)`);
    return existing.id;
  }
  const product = await creemRequest("/v1/products", productEntity, {
    method: "POST",
    body: {
      name: `Style license: ${demoStyle.name}`,
      description: `Use ${demoStyle.author}'s ${demoStyle.name} editing style in Creator Studio. ${demoStyle.sharePercent}% goes to the creator.`,
      price: demoStyle.price,
      currency: demoStyle.currency,
      billing_type: "onetime",
      tax_mode: "inclusive",
      tax_category: "saas",
      external_id: demoStyle.externalId,
      metadata: { app: "creator-studio", kind: "style", style_id: demoStyle.id },
      features: [{ type: "licenseKey", description: "Style license key", license_key: { activation_limit: null, expiry: null } }],
    },
  });
  console.log(`+ Style ${demoStyle.name}: ${product.id} (created)`);
  return product.id;
}

async function ensureDemoStyleSplit(productId: string) {
  const storeId = process.env.CREEM_DEMO_AUTHOR_STORE_ID?.trim();
  if (!storeId) {
    console.log(`- Style split: skipped (set CREEM_DEMO_AUTHOR_STORE_ID to pay ${demoStyle.author}'s share to a Creem store)`);
    return;
  }
  for (let page = 1; page <= 10; page += 1) {
    const { items, pagination } = await creemRequest("/v1/splits", splitPage, { query: { page_number: page, page_size: 50 } });
    const existing = items.find((split) => split.type === "product" && (split.type_reference === productId
      || (typeof split.type_reference === "object" && split.type_reference !== null && "id" in split.type_reference && split.type_reference.id === productId)));
    if (existing) {
      const recipient = existing.recipients?.[0];
      console.log(`✓ Style split: ${existing.id} (exists, ${existing.enabled === false ? "disabled" : "enabled"}`
        + `${recipient ? `, ${recipient.amount}% to ${recipient.recipient_reference}` : ""})`);
      if (recipient && recipient.recipient_reference !== storeId) {
        console.log(`  Note: it pays ${recipient.recipient_reference}, not CREEM_DEMO_AUTHOR_STORE_ID. Delete it in Creem to recreate.`);
      }
      return;
    }
    if (!pagination?.next_page || items.length === 0) break;
  }
  const split = await creemRequest("/v1/splits", splitEntity, {
    method: "POST",
    body: {
      description: `${demoStyle.name} by ${demoStyle.author}: ${demoStyle.sharePercent}% to the author`,
      type: "product",
      type_reference: productId,
      recipients: [{ recipient_type: "store", recipient_reference: storeId, amount: demoStyle.sharePercent }],
    },
  });
  console.log(`+ Style split: ${split.id} (created, ${demoStyle.sharePercent}% to ${storeId})`);
}

async function main() {
  const apiKey = process.env.CREEM_API_KEY;
  if (!apiKey?.startsWith("creem_")) throw new Error("Set CREEM_API_KEY in .env.local to a Creem API key (creem_test_… or creem_…).");
  const mode = creemMode();
  console.log(`Creem ${mode === "live" ? "LIVE" : "test"} API: ${creemApiBase()} · currency ${packCurrency()}`);
  const productIds = [];
  for (const pack of creditPacks) productIds.push(await ensureProduct(pack));
  // The demo code and the seeded style's sandbox author split are for test mode. The code is public in
  // this repository, so it is never created in the live store.
  if (mode === "live") {
    await ensureDemoStyleProduct();
  } else {
    await ensureDiscount(productIds);
    await ensureDemoStyleSplit(await ensureDemoStyleProduct());
  }
  console.log("\nDone. Restart `npm run dev` so the app picks up the products.");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
