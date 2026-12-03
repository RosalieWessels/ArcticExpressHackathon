import { AppError } from "@/lib/http";
import { store } from "@/lib/projects/store";
import type { ProductionBudget, User } from "@/types";

export function estimateCost() {
  return { credits: 5 };
}

export async function getCreditBalance(user: User) {
  return { credits: await store().getBalance(user.id) };
}

export async function reserveCredits(user: User, credits: number, budget?: ProductionBudget) {
  if (budget && credits > budget.maxCredits) throw new AppError(402, "This edit exceeds the authorized budget.");
  await store().changeBalance(user.id, -credits);
}

export async function addCredits(userId: string, amount: number) {
  await store().changeBalance(userId, amount);
}
