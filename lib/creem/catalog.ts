import { AppError } from "@/lib/http";

/** Credits one autonomous edit or revision costs: worker compute plus our Claude tokens. */
export const editCredits = 5;
/** Credits to render an EditPlan the creator's own Claude wrote: worker compute only. */
export const renderCredits = 2;
/** Credits to analyze up to 10 videos in one batch. */
export const analyzeCredits = 1;
/** Credits for suggestions Claude writes up: our Claude tokens. Suggestions straight from the checks (no API key) are free. */
export const suggestionsCredits = 1;

/** What each kind of job costs, for agents and the dashboard. */
export const jobCosts = { autonomousEdit: editCredits, renderPlan: renderCredits, analyzeBatch: analyzeCredits, suggestions: suggestionsCredits } as const;

/**
 * Production credit packs sold through Creem. The server owns this list, so a client can only pick a
 * pack ID and never a Creem product ID or price. `externalId` links each pack to its Creem test
 * product, which `npm run creem:setup` creates.
 */
export const creditPacks = [
  { id: "starter", name: "Starter pack", credits: 20, price: 500, description: "4 edits or revisions. Enough to try a style." },
  { id: "creator", name: "Creator pack", credits: 60, price: 1200, description: "12 edits or revisions for a weekly posting rhythm." },
  { id: "studio", name: "Studio pack", credits: 150, price: 2500, description: "30 edits or revisions for series and client work." },
] as const;

export type CreditPack = typeof creditPacks[number];
export type CreditPackId = CreditPack["id"];
export const creditPackIds = creditPacks.map((pack) => pack.id) as [CreditPackId, ...CreditPackId[]];

export const demoDiscountCode = "ARCTIC25";

export function packCurrency() {
  return (process.env.CREEM_CURRENCY || "EUR").toUpperCase();
}

export function packExternalId(pack: CreditPack) {
  return `creator-studio-credits-${pack.id}`;
}

export function findPack(packId: string) {
  const pack = creditPacks.find((candidate) => candidate.id === packId);
  if (!pack) throw new AppError(404, "Unknown credit pack.");
  return pack;
}

/** Public catalog entry with the edit count and per-edit price worked out for display. */
export function describePack(pack: CreditPack) {
  const edits = Math.floor(pack.credits / editCredits);
  return {
    id: pack.id, name: pack.name, description: pack.description, credits: pack.credits, edits,
    price: pack.price, currency: packCurrency(), pricePerEdit: Math.round(pack.price / edits),
  };
}
