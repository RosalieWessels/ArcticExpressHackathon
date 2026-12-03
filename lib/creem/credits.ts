import { randomUUID } from "node:crypto";
import { AppError } from "@/lib/http";
import { store } from "@/lib/projects/store";
import type { CreditTransactionKind, ProductionBudget, User } from "@/types";
import { editCredits } from "./catalog";
import { insufficient, walletBalance, walletCredit, walletDebit, walletEnabled, walletReverse } from "./wallet";

/*
 * Production credits. With a Creem test key, Creem's customer-credits wallet is the source of truth
 * and the local ledger mirrors each change with its Creem transaction ID. Without a key, the local
 * ledger is the balance (demo mode).
 */

export function estimateCost() {
  return { credits: editCredits };
}

function localBalance(userId: string) {
  return store().balances.get(userId) ?? 0;
}

/** Records a change in the local ledger. In demo mode this is also the balance. */
function record(userId: string, kind: CreditTransactionKind, credits: number, description: string, reference?: string, balanceAfter?: number, creemTransactionId?: string) {
  const { balances, ledger } = store();
  // Creem replays an idempotent write with the original transaction; record each transaction once.
  if (creemTransactionId && ledger.some((entry) => entry.creemTransactionId === creemTransactionId)) {
    if (balanceAfter !== undefined) balances.set(userId, balanceAfter);
    return balanceAfter ?? localBalance(userId);
  }
  const nextLocal = localBalance(userId) + credits;
  balances.set(userId, balanceAfter ?? nextLocal);
  ledger.push({
    id: randomUUID(), userId, kind, credits, balanceAfter: balanceAfter ?? nextLocal, description, reference,
    creemTransactionId, createdAt: new Date().toISOString(),
  });
  return balanceAfter ?? nextLocal;
}

export async function getCreditBalance(user: User): Promise<{ credits: number; source: "creem" | "local" }> {
  if (!walletEnabled()) return { credits: localBalance(user.id), source: "local" };
  const credits = await walletBalance(user.id);
  store().balances.set(user.id, credits);
  return { credits, source: "creem" };
}

/** Adds purchased or restored credits once per `reference` (used as the idempotency key). */
export async function grantCredits(userId: string, kind: "purchase" | "restore", credits: number, description: string, reference: string) {
  if (!walletEnabled()) return record(userId, kind, credits, description, reference);
  const transactionId = await walletCredit(userId, credits, reference, `${kind}:${reference}`);
  return record(userId, kind, credits, description, reference, await walletBalance(userId), transactionId);
}

/** Spends credits for an edit. Returns the Creem transaction ID in wallet mode. */
export async function spendCredits(user: User, credits: number, budget: ProductionBudget | undefined, jobId: string) {
  if (budget && credits > budget.maxCredits) throw new AppError(402, "This edit exceeds the authorized budget.");
  if (!walletEnabled()) {
    const balance = localBalance(user.id);
    if (credits > balance) throw insufficient(credits, balance);
    record(user.id, "edit", -credits, "Edit or revision", jobId);
    return undefined;
  }
  const transactionId = await walletDebit(user.id, credits, `job:${jobId}`, `edit:${jobId}`);
  record(user.id, "edit", -credits, "Edit or revision", jobId, await walletBalance(user.id), transactionId);
  return transactionId;
}

/** Returns the credits of a failed job, by reversing its Creem debit in wallet mode. */
export async function restoreCredits(userId: string, credits: number, jobId: string, transactionId?: string) {
  if (!walletEnabled() || !transactionId) {
    record(userId, "restore", credits, "Credits returned for a failed edit", jobId);
    return;
  }
  await walletReverse(transactionId);
  record(userId, "restore", credits, "Credits returned for a failed edit", jobId, await walletBalance(userId));
}

/**
 * Removes refunded credits. Creem never lets a balance go negative, so in wallet mode this removes
 * what is left and reports the shortfall.
 */
export async function revokeCredits(userId: string, credits: number, description: string, reference: string) {
  if (!walletEnabled()) {
    record(userId, "refund", -credits, description, reference);
    return { revoked: credits, shortfall: 0 };
  }
  const available = await walletBalance(userId);
  const revoked = Math.min(credits, available);
  let transactionId: string | undefined;
  if (revoked > 0) transactionId = await walletDebit(userId, revoked, `refund:${reference}`, `refund:${reference}`);
  const shortfall = credits - revoked;
  record(userId, "refund", -revoked, shortfall ? `${description} (${shortfall} credits already spent)` : description,
    reference, await walletBalance(userId), transactionId);
  return { revoked, shortfall };
}

export function listCreditTransactions(user: User, limit = 20) {
  return store().ledger.filter((entry) => entry.userId === user.id).slice(-limit).reverse();
}
