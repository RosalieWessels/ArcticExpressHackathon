import { listedAdmin } from "@/lib/admin/access";
import { AppError } from "@/lib/http";
import { store } from "@/lib/projects/store";
import type { User } from "@/types";
import { creemMode } from "./client";

/*
 * Pay to start: with REQUIRE_PURCHASE=true and a Creem key, a new account must buy a credit pack
 * before it can use the app. The Studio shows the packs until the first purchase, and the server
 * refuses edits until then. PAYWALL_EXEMPT_EMAILS (comma-separated) lets the team and judges in
 * without paying, and so does being an admin (ADMIN_EMAILS or ADMIN_USER_IDS).
 */

export function purchaseRequired() {
  if (process.env.REQUIRE_PURCHASE !== "true") return false;
  try {
    return creemMode() !== "mock";
  } catch {
    return false;
  }
}

function exempt(user: User) {
  // Only listed admins: the demo creator (AUTH_MODE=demo) still sees the paywall, so it can be tested locally.
  if (listedAdmin(user)) return true;
  const emails = (process.env.PAYWALL_EXEMPT_EMAILS ?? "").split(",").map((email) => email.trim().toLowerCase()).filter(Boolean);
  return Boolean(user.email && emails.includes(user.email.toLowerCase()));
}

/** True once the account has bought at least one pack (a purchase in its credit ledger). */
async function hasPurchased(user: User) {
  const transactions = await store().listCreditTransactions(user.id, 200);
  return transactions.some((transaction) => transaction.kind === "purchase" && transaction.credits > 0);
}

/** Whether this account still has to buy its first pack before using the app. */
export async function needsPurchase(user: User) {
  if (!purchaseRequired() || exempt(user)) return false;
  return !await hasPurchased(user);
}

/** Refuses paid work until the account's first purchase. */
export async function requirePurchase(user: User) {
  if (await needsPurchase(user)) throw new AppError(402, "Buy a credit pack to start editing with Atelier.");
}
