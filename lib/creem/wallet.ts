import { z } from "zod";
import { startingCredits } from "@/lib/config";
import { AppError } from "@/lib/http";
import { store } from "@/lib/projects/store";
import { CreemApiError, creemMode, creemRequest } from "./client";

/**
 * Creem customer-credits wallet. In Creem test mode each app user is linked to a Creem customer
 * (`external_id` = user ID) with a `production` credit account, and Creem holds the balance.
 * Every write carries an idempotency key, so retries never apply twice.
 */
export const walletAccountName = "production";

const customerEntity = z.object({ id: z.string(), external_id: z.string().nullish() }).loose();
const accountEntity = z.object({ id: z.string(), customer_id: z.string(), name: z.string(), status: z.string() }).loose();
const accountList = z.object({ data: z.array(accountEntity) }).loose();
const balanceEntity = z.object({ balance: z.string() }).loose();
const transactionEntity = z.object({ id: z.string() }).loose();

/**
 * Test mode only. In live mode balances stay in the app's own ledger (Firestore), because the wallet
 * would create real Creem customers with placeholder emails.
 */
export function walletEnabled() {
  return creemMode() === "test" && process.env.CREEM_WALLET !== "off";
}

/**
 * The email used for a user's Creem customer: the account email when the caller knows it (Firebase
 * sign-in), so the wallet shares the customer Creem checkout creates for the same email. The demo user
 * has no email and gets a stable placeholder.
 */
function walletEmail(userId: string, email?: string) {
  return email?.trim().toLowerCase() || `${userId}@example.com`;
}

export function insufficient(needed: number, balance: number) {
  return new AppError(402, `Insufficient production credits: this edit needs ${needed} and the balance is ${balance}. Buy a credit pack to continue.`);
}

/** Maps Creem failures to app errors without leaking provider details. */
async function creem<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (error instanceof CreemApiError) {
      console.error(`Creem wallet: ${error.message}`);
      if (error.status === 401 || error.status === 403) throw new AppError(502, "Creem rejected the API key.");
      if (error.code === "credits_account_frozen" || error.code === "credits_account_closed") {
        throw new AppError(409, "This credit wallet is frozen or closed in Creem.");
      }
    }
    throw new AppError(502, "The Creem credit wallet is not reachable right now.");
  }
}

const pending = new Map<string, Promise<{ customerId: string; accountId: string }>>();

/** Finds or creates the user's Creem customer and `production` credit account, once per process. */
async function walletFor(userId: string, email?: string) {
  const known = await store().getWallet(userId);
  if (known) return known;
  let lookup = pending.get(userId);
  if (!lookup) {
    lookup = linkWallet(userId, email).finally(() => pending.delete(userId));
    pending.set(userId, lookup);
  }
  return lookup;
}

async function linkWallet(userId: string, accountEmail?: string) {
  const email = walletEmail(userId, accountEmail);
  let customer: z.infer<typeof customerEntity>;
  try {
    customer = await creemRequest("/v1/customers", customerEntity, { query: { email } });
  } catch (error) {
    if (!(error instanceof CreemApiError && error.status === 404)) return creem(() => Promise.reject(error));
    customer = await creem(() => creemRequest("/v1/customers", customerEntity, {
      method: "POST", body: { email, name: userId, external_id: userId },
    }));
  }
  const { data } = await creem(() => creemRequest("/v1/customer-credits/accounts", accountList, { query: { customer_id: customer.id, limit: 50 } }));
  let account = data.find((candidate) => candidate.name === walletAccountName);
  if (!account) {
    try {
      account = await creemRequest("/v1/customer-credits/accounts", accountEntity, {
        method: "POST",
        body: { customer_id: customer.id, name: walletAccountName, unit_label: "credits", initial_balance: String(startingCredits) },
      });
    } catch (error) {
      // Another request created it first.
      if (!(error instanceof CreemApiError && error.status === 409)) return creem(() => Promise.reject(error));
      const again = await creem(() => creemRequest("/v1/customer-credits/accounts", accountList, { query: { customer_id: customer.id, limit: 50 } }));
      account = again.data.find((candidate) => candidate.name === walletAccountName);
      if (!account) throw new AppError(502, "The Creem credit wallet could not be created.");
    }
  }
  const wallet = { customerId: customer.id, accountId: account.id };
  await store().saveWallet(userId, wallet);
  return wallet;
}

/** `email` is only used the first time, to link a new user to a Creem customer. */
export async function walletBalance(userId: string, email?: string): Promise<number> {
  const { accountId } = await walletFor(userId, email);
  const { balance } = await creem(() => creemRequest(`/v1/customer-credits/accounts/${accountId}/balance`, balanceEntity));
  return Number(balance);
}

/** Adds credits and returns the Creem transaction ID. */
export async function walletCredit(userId: string, amount: number, reference: string, idempotencyKey: string): Promise<string> {
  const { accountId } = await walletFor(userId);
  const transaction = await creem(() => creemRequest(`/v1/customer-credits/accounts/${accountId}/credit`, transactionEntity, {
    method: "POST", body: { amount: String(amount), reference, idempotency_key: idempotencyKey },
  }));
  return transaction.id;
}

/** Removes credits and returns the Creem transaction ID. Throws AppError 402 when the balance is too low. */
export async function walletDebit(userId: string, amount: number, reference: string, idempotencyKey: string, email?: string): Promise<string> {
  const { accountId } = await walletFor(userId, email);
  try {
    const transaction = await creemRequest(`/v1/customer-credits/accounts/${accountId}/debit`, transactionEntity, {
      method: "POST", body: { amount: String(amount), reference, idempotency_key: idempotencyKey },
    });
    return transaction.id;
  } catch (error) {
    if (error instanceof CreemApiError && error.code === "insufficient_balance") throw insufficient(amount, await walletBalance(userId));
    return creem(() => Promise.reject(error));
  }
}

/** Reverses a Creem credits transaction, for example the debit of a failed edit. Idempotent in Creem. */
export async function walletReverse(transactionId: string): Promise<void> {
  await creem(() => creemRequest(`/v1/customer-credits/transactions/${transactionId}/reverse`, transactionEntity, { method: "POST" }));
}

/** Links shown in the UI so people can find the wallet in Creem's dashboard. */
export async function walletInfo(userId: string) {
  if (!walletEnabled()) return undefined;
  return walletFor(userId);
}
