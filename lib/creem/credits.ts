import { AppError } from "@/lib/http";
import { store } from "@/lib/projects/store";
import type { ProductionBudget, User } from "@/types";

export function estimateCost() {
  return { credits: 5 };
}

export function getCreditBalance(user: User) {
  return { credits: store().balances.get(user.id) ?? 0 };
}

export function reserveCredits(user: User, credits: number, budget?: ProductionBudget) {
  if (budget && credits > budget.maxCredits) throw new AppError(402, "This edit exceeds the authorized budget.");
  const balance = getCreditBalance(user).credits;
  if (credits > balance) throw new AppError(402, "Insufficient production credits.");
  store().balances.set(user.id, balance - credits);
}

export function addCredits(userId: string, amount: number) {
  const { balances } = store();
  balances.set(userId, (balances.get(userId) ?? 0) + amount);
}
