"use client";

import { useEffect, useState, type FormEvent } from "react";
import { CircleCheck, CreditCard, LoaderCircle, Wallet } from "lucide-react";
import { api, json, message } from "@/components/api";
import { Button } from "@/components/ui/button";
import { billingUpdatedEvent, LicenseKey } from "@/components/marketplace/style-marketplace";
import type { CreditTransaction } from "@/types";

export interface CreditPackView {
  id: string;
  name: string;
  description: string;
  credits: number;
  edits: number;
  price: number;
  currency: string;
  pricePerEdit: number;
}

export interface Billing {
  mode: "mock" | "test";
  credits: number;
  /** "creem" when the balance lives in the Creem customer-credits wallet. */
  balanceSource?: "creem" | "local";
  editCost: number;
  packs: CreditPackView[];
  transactions: CreditTransaction[];
}

interface CheckoutStatus {
  requestId: string;
  kind?: "credits" | "style";
  packId?: string;
  styleId?: string;
  credits: number;
  status: "pending" | "paid" | "refunded";
  licenseKey?: string;
}

type Confirmation =
  | { state: "waiting" }
  | { state: "paid"; kind: "credits"; credits: number }
  | { state: "paid"; kind: "style"; licenseKey?: string }
  | { state: "timeout" };

const pollMs = 3000;
const pollAttempts = 40;

function money(minorUnits: number, currency: string) {
  return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(minorUnits / 100);
}

export function BillingPanel({ billing, onRefresh }: { billing: Billing; onRefresh: () => Promise<void> }) {
  const [packId, setPackId] = useState(billing.packs[1]?.id ?? billing.packs[0]?.id);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState<Confirmation>();

  // Creem returns the buyer to /dashboard?checkout=<requestId>. Poll until the payment is confirmed
  // by the webhook or by the server reading the checkout back from Creem.
  useEffect(() => {
    const requestId = new URLSearchParams(window.location.search).get("checkout");
    if (!requestId) return;
    window.history.replaceState(null, "", window.location.pathname);
    let cancelled = false;
    setConfirmation({ state: "waiting" });
    (async () => {
      for (let attempt = 0; attempt < pollAttempts && !cancelled; attempt += 1) {
        try {
          const status = await api<CheckoutStatus>(`/api/billing/checkouts/${encodeURIComponent(requestId)}`);
          if (status.status !== "pending") {
            setConfirmation(status.kind === "style"
              ? { state: "paid", kind: "style", licenseKey: status.licenseKey }
              : { state: "paid", kind: "credits", credits: status.credits });
            await onRefresh();
            window.dispatchEvent(new Event(billingUpdatedEvent));
            return;
          }
        } catch (failure) {
          setError(message(failure));
          setConfirmation(undefined);
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, pollMs));
      }
      if (!cancelled) setConfirmation({ state: "timeout" });
    })();
    return () => { cancelled = true; };
  }, [onRefresh]);

  async function buy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      const result = await api<{ mode: "mock" } | { mode: "test"; checkoutUrl: string }>(
        "/api/billing/checkout", json({ packId, discountCode: form.get("discountCode") || undefined }),
      );
      if (result.mode === "test") {
        window.location.assign(result.checkoutUrl);
        return;
      }
      await onRefresh();
    } catch (failure) {
      setError(message(failure));
    }
    setPending(false);
  }

  const selected = billing.packs.find((pack) => pack.id === packId);
  return (
    <section className="panel billing-panel" id="billing" aria-labelledby="billing-title">
      <div className="billing-head">
        <div>
          <h2 id="billing-title">Production credits</h2>
          <p className="muted">One edit or revision uses {billing.editCost} credits. Payments run through Creem, our merchant of record.</p>
        </div>
        <div className="billing-balance-wrap">
          <p className="billing-balance"><strong>{billing.credits}</strong> <span>credits</span></p>
          {billing.balanceSource === "creem" && <span className="wallet-badge"><Wallet size={15} aria-hidden="true" /> Synced with Creem wallet</span>}
        </div>
      </div>

      {confirmation?.state === "waiting" && <p role="status" className="notice"><LoaderCircle className="animate-spin" size={18} aria-hidden="true" /> Confirming your payment with Creem…</p>}
      {confirmation?.state === "paid" && confirmation.kind === "credits" && <p role="status" className="notice notice-success"><CircleCheck size={18} aria-hidden="true" /> Payment confirmed. {confirmation.credits} credits were added.</p>}
      {confirmation?.state === "paid" && confirmation.kind === "style" && <div role="status" className="notice notice-success notice-stack">
        <span className="notice-line"><CircleCheck size={18} aria-hidden="true" /> Style unlocked.</span>
        {confirmation.licenseKey && <LicenseKey value={confirmation.licenseKey} />}
      </div>}
      {confirmation?.state === "timeout" && <p role="status" className="notice">Creem has not confirmed the payment yet. Refresh this page in a moment.</p>}
      {error && <p role="alert" className="error">{error}</p>}

      <form onSubmit={buy} className="billing-form">
        <fieldset className="pack-grid">
          <legend className="sr-only">Credit pack</legend>
          {billing.packs.map((pack) => (
            <label key={pack.id} className="pack-option">
              <input type="radio" name="pack" value={pack.id} checked={pack.id === packId} onChange={() => setPackId(pack.id)} />
              <span className="pack-name">{pack.name}</span>
              <span className="pack-price">{money(pack.price, pack.currency)}</span>
              <span className="pack-credits">{pack.credits} credits · {pack.edits} edits</span>
              <small>{money(pack.pricePerEdit, pack.currency)} per edit. {pack.description}</small>
            </label>
          ))}
        </fieldset>
        <div className="billing-actions">
          {billing.mode === "test" && <label className="discount-field">Discount code
            <input name="discountCode" maxLength={40} placeholder="e.g. ARCTIC25" autoComplete="off" />
          </label>}
          <Button disabled={pending || !selected}>
            <CreditCard size={18} aria-hidden="true" />
            {billing.mode === "test" ? `Buy ${selected?.name ?? "pack"} with Creem` : `Add ${selected?.name ?? "pack"} (demo)`}
          </Button>
        </div>
        {billing.mode === "mock" && <small>Demo mode: no Creem key is set, so packs are added without payment.</small>}
        {billing.mode === "test" && <small>Creem test mode: pay with card 4111 1111 1111 1111 with any future date and CVC.</small>}
      </form>

      <h3 className="ledger-title">Recent activity</h3>
      <ul className="item-list ledger">
        {billing.transactions.map((entry) => (
          <li key={entry.id}>
            <span>{entry.description}</span>
            <span className={entry.credits >= 0 ? "ledger-credit" : "ledger-debit"}>{entry.credits >= 0 ? "+" : "−"}{Math.abs(entry.credits)}</span>
            <small>{new Date(entry.createdAt).toLocaleString()} · balance {entry.balanceAfter}</small>
            {entry.creemTransactionId && <small className="ledger-creem-id" title={entry.creemTransactionId}>
              Creem wallet · <code>{entry.creemTransactionId}</code>
            </small>}
          </li>
        ))}
      </ul>
    </section>
  );
}
