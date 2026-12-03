import { AppError } from "@/lib/http";
import { store } from "@/lib/projects/store";
import type { CreditTransactionKind, ProductionBudget, User } from "@/types";
import { editCredits } from "./catalog";

export function estimateCost() {
  return { credits: editCredits };
}

export async function getCreditBalance(user: User) {
  return { credits: await store().getBalance(user.id) };
}

/** Applies a signed credit change and records it in the ledger. Returns the new balance. */
export function recordCredits(userId: string, kind: CreditTransactionKind, credits: number, description: string, reference?: string) {
  return store().recordCredits({ userId, kind, credits, description, reference });
}

/** Spends credits for an edit. The balance check and the deduction happen in one transaction. */
export async function reserveCredits(user: User, credits: number, budget?: ProductionBudget, jobId?: string) {
  if (budget && credits > budget.maxCredits) throw new AppError(402, "This edit exceeds the authorized budget.");
  await store().recordCredits({
    userId: user.id, kind: "edit", credits: -credits, description: "Edit or revision", reference: jobId, requireFunds: true,
  });
}

/** Returns the credits reserved for a job whose worker failed. */
export async function restoreCredits(userId: string, credits: number, jobId: string) {
  await recordCredits(userId, "restore", credits, "Credits returned for a failed edit", jobId);
}

export function listCreditTransactions(user: User, limit = 20) {
  return store().listCreditTransactions(user.id, limit);
}
