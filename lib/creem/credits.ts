import { randomUUID } from "node:crypto";
import { AppError } from "@/lib/http";
import { store } from "@/lib/projects/store";
import type { CreditTransactionKind, ProductionBudget, User } from "@/types";
import { editCredits } from "./catalog";

export function estimateCost() {
  return { credits: editCredits };
}

export function getCreditBalance(user: User) {
  return { credits: store().balances.get(user.id) ?? 0 };
}

/** Applies a signed credit change and records it in the ledger. Returns the new balance. */
export function recordCredits(userId: string, kind: CreditTransactionKind, credits: number, description: string, reference?: string) {
  const { balances, ledger } = store();
  const balanceAfter = (balances.get(userId) ?? 0) + credits;
  balances.set(userId, balanceAfter);
  ledger.push({ id: randomUUID(), userId, kind, credits, balanceAfter, description, reference, createdAt: new Date().toISOString() });
  return balanceAfter;
}

export function reserveCredits(user: User, credits: number, budget?: ProductionBudget, jobId?: string) {
  if (budget && credits > budget.maxCredits) throw new AppError(402, "This edit exceeds the authorized budget.");
  const balance = getCreditBalance(user).credits;
  if (credits > balance) {
    throw new AppError(402, `Insufficient production credits: this edit needs ${credits} and the balance is ${balance}. Buy a credit pack to continue.`);
  }
  recordCredits(user.id, "edit", -credits, "Edit or revision", jobId);
}

/** Returns the credits reserved for a job whose worker failed. */
export function restoreCredits(userId: string, credits: number, jobId: string) {
  recordCredits(userId, "restore", credits, "Credits returned for a failed edit", jobId);
}

export function listCreditTransactions(user: User, limit = 20) {
  return store().ledger.filter((entry) => entry.userId === user.id).slice(-limit).reverse();
}
