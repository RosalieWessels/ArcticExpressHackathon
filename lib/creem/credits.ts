import { AppError } from "@/lib/http";
import { store } from "@/lib/projects/store";
import type { CreditTransactionKind, ProductionBudget, User } from "@/types";
import { analyzeCredits, editCredits, jobCosts, renderCredits, suggestionsCredits } from "./catalog";
import { walletBalance, walletCredit, walletDebit, walletEnabled, walletReverse } from "./wallet";

/*
 * Production credits. With a Creem test key, Creem's customer-credits wallet is the source of truth
 * and the stored ledger mirrors each change with its Creem transaction ID and Creem's balance.
 * Without a key, the store's transactional balance and ledger are the source of truth.
 */

/** Credits for one job: an autonomous edit by default, a plan render, an analysis batch, or suggestions. */
export function estimateCost(kind: "autonomous" | "render" | "analyze" | "suggestions" = "autonomous") {
  const credits = kind === "render" ? renderCredits : kind === "analyze" ? analyzeCredits : kind === "suggestions" ? suggestionsCredits : editCredits;
  return { credits, costs: jobCosts };
}

/** Mirrors a Creem wallet change in the stored ledger, once per Creem transaction. */
async function mirror(userId: string, kind: CreditTransactionKind, credits: number, description: string, reference: string, creemTransactionId?: string) {
  return store().recordCredits({
    userId, kind, credits, description, reference, creemTransactionId, balanceAfter: await walletBalance(userId),
  });
}

export async function getCreditBalance(user: User): Promise<{ credits: number; source: "creem" | "local" }> {
  if (!walletEnabled()) return { credits: await store().getBalance(user.id), source: "local" };
  const credits = await walletBalance(user.id, user.email);
  await store().setBalance(user.id, credits);
  return { credits, source: "creem" };
}

/** Adds purchased or restored credits. In wallet mode `reference` is also the Creem idempotency key. */
export async function grantCredits(userId: string, kind: "purchase" | "restore", credits: number, description: string, reference: string) {
  if (!walletEnabled()) return store().recordCredits({ userId, kind, credits, description, reference });
  const transactionId = await walletCredit(userId, credits, reference, `${kind}:${reference}`);
  return mirror(userId, kind, credits, description, reference, transactionId);
}

/**
 * Spends credits for a job (`jobId` is also the idempotency reference). Returns the Creem
 * transaction ID in wallet mode.
 */
export async function spendCredits(user: User, credits: number, budget: ProductionBudget | undefined, jobId: string, description = "Edit or revision") {
  if (budget && credits > budget.maxCredits) throw new AppError(402, "This edit exceeds the authorized budget.");
  if (!walletEnabled()) {
    // The balance check and the deduction happen in one transaction.
    await store().recordCredits({
      userId: user.id, kind: "edit", credits: -credits, description, reference: jobId, requireFunds: true,
    });
    return undefined;
  }
  const transactionId = await walletDebit(user.id, credits, `job:${jobId}`, `edit:${jobId}`, user.email);
  await mirror(user.id, "edit", -credits, description, jobId, transactionId);
  return transactionId;
}

/** Returns the credits of a failed job, by reversing its Creem debit in wallet mode. */
export async function restoreCredits(userId: string, credits: number, jobId: string, transactionId?: string) {
  const description = "Credits returned for a failed edit";
  if (!walletEnabled() || !transactionId) {
    await store().recordCredits({ userId, kind: "restore", credits, description, reference: jobId });
    return;
  }
  await walletReverse(transactionId);
  await mirror(userId, "restore", credits, description, jobId);
}

/**
 * Removes refunded credits. Creem never lets a balance go negative, so in wallet mode this removes
 * what is left and reports the shortfall.
 */
export async function revokeCredits(userId: string, credits: number, description: string, reference: string) {
  if (!walletEnabled()) {
    await store().recordCredits({ userId, kind: "refund", credits: -credits, description, reference });
    return { revoked: credits, shortfall: 0 };
  }
  const available = await walletBalance(userId);
  const revoked = Math.min(credits, available);
  let transactionId: string | undefined;
  if (revoked > 0) transactionId = await walletDebit(userId, revoked, `refund:${reference}`, `refund:${reference}`);
  const shortfall = credits - revoked;
  await mirror(userId, "refund", -revoked, shortfall ? `${description} (${shortfall} credits already spent)` : description,
    reference, transactionId);
  return { revoked, shortfall };
}

export function listCreditTransactions(user: User, limit = 20) {
  return store().listCreditTransactions(user.id, limit);
}
