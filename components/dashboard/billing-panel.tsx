"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Check, CircleCheck, CreditCard, Info, LoaderCircle, Wallet } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { api, json, message } from "@/components/api";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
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
  mode: "mock" | "test" | "live";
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
  const reduceMotion = useReducedMotion();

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
      const result = await api<{ mode: "mock" } | { mode: "test" | "live"; checkoutUrl: string }>(
        "/api/billing/checkout", json({ packId, discountCode: form.get("discountCode") || undefined }),
      );
      if (result.mode !== "mock") {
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
  const recommendedId = billing.packs.length > 2 ? billing.packs[1]?.id : undefined;
  return (
    <section className="panel billing-panel" id="billing" aria-labelledby="billing-title">
      <div className="billing-head">
        <div className="section-intro">
          <h2 id="billing-title">Production credits</h2>
          <p className="muted">One edit or revision uses {billing.editCost} credits. Payments run through Creem, our merchant of record.</p>
        </div>
        <div className="billing-balance-wrap">
          <p className="billing-balance"><strong>{billing.credits}</strong> <span>credits</span></p>
          {billing.balanceSource === "creem" && <span className="wallet-badge"><span className="status-dot" aria-hidden="true" /><Wallet size={13} aria-hidden="true" /> Synced with Creem wallet</span>}
        </div>
      </div>

      <AnimatePresence initial={false}>
        {(confirmation || error) && (
          <motion.div
            key={confirmation?.state === "paid" ? `paid-${confirmation.kind}` : confirmation?.state ?? "error"}
            className="billing-messages"
            initial={reduceMotion ? false : { opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: -4 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          >
            {confirmation?.state === "waiting" && <p role="status" className="notice"><LoaderCircle className="animate-spin" size={18} aria-hidden="true" /> Confirming your payment with Creem…</p>}
            {confirmation?.state === "paid" && confirmation.kind === "credits" && <p role="status" className="notice notice-success"><CircleCheck size={18} aria-hidden="true" /> Payment confirmed. {confirmation.credits} credits were added.</p>}
            {confirmation?.state === "paid" && confirmation.kind === "style" && <div role="status" className="notice notice-success notice-stack">
              <span className="notice-line"><CircleCheck size={18} aria-hidden="true" /> Style unlocked.</span>
              {confirmation.licenseKey && <LicenseKey value={confirmation.licenseKey} />}
            </div>}
            {confirmation?.state === "timeout" && <p role="status" className="notice">Creem has not confirmed the payment yet. Refresh this page in a moment.</p>}
            {error && <p role="alert" className="error">{error}</p>}
          </motion.div>
        )}
      </AnimatePresence>

      <form onSubmit={buy} className="billing-form">
        <fieldset className="pack-grid">
          <legend className="sr-only">Credit pack</legend>
          {billing.packs.map((pack) => {
            const checked = pack.id === packId;
            return (
              <label key={pack.id} className={cn("pack-option", pack.id === recommendedId && "pack-recommended")}>
                <input type="radio" name="pack" value={pack.id} checked={checked} onChange={() => setPackId(pack.id)} />
                <span className="pack-top">
                  <span className="pack-name">{pack.name}</span>
                  {pack.id === recommendedId && <span className="pack-flag">Recommended</span>}
                  <span className="pack-check" aria-hidden="true">
                    <AnimatePresence initial={false}>
                      {checked && (
                        <motion.span
                          key="check"
                          className="pack-check-mark"
                          initial={reduceMotion ? false : { scale: 0.4, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          exit={reduceMotion ? { opacity: 0, transition: { duration: 0 } } : { scale: 0.4, opacity: 0 }}
                          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                        >
                          <Check size={12} strokeWidth={3} />
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </span>
                </span>
                <span className="pack-price">{money(pack.price, pack.currency)}</span>
                <span className="pack-credits"><span>{pack.credits} credits</span><span className="pack-edits">{pack.edits} edits</span></span>
                <small className="pack-detail"><span className="pack-per-edit">{money(pack.pricePerEdit, pack.currency)} per edit.</span> {pack.description}</small>
              </label>
            );
          })}
        </fieldset>
        <div className="billing-actions">
          {billing.mode !== "mock" && <label className="discount-field">Discount code
            <input name="discountCode" maxLength={40} placeholder="e.g. ARCTIC25" autoComplete="off" />
          </label>}
          <Button disabled={pending || !selected} className="billing-buy">
            {pending ? <LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> : <CreditCard size={16} aria-hidden="true" />}
            {billing.mode !== "mock" ? `Buy ${selected?.name ?? "pack"} with Creem` : `Add ${selected?.name ?? "pack"} (demo)`}
          </Button>
        </div>
        {billing.mode === "mock" && <small className="billing-note"><Info size={14} aria-hidden="true" /> Demo mode: no Creem key is set, so packs are added without payment.</small>}
        {billing.mode === "test" && <small className="billing-note"><Info size={14} aria-hidden="true" /> Creem test mode: pay with card 4111 1111 1111 1111 with any future date and CVC.</small>}
        {billing.mode === "live" && <small className="billing-note"><Info size={14} aria-hidden="true" /> Secure checkout by Creem. Credits arrive as soon as the payment goes through.</small>}
      </form>

      <div className="ledger-block">
        <h3 className="ledger-title">Recent activity</h3>
        <ul className="item-list ledger">
          {billing.transactions.map((entry) => (
            <li key={entry.id}>
              <span className="ledger-description">{entry.description}</span>
              <span className={entry.credits >= 0 ? "ledger-credit" : "ledger-debit"}>{entry.credits >= 0 ? "+" : "−"}{Math.abs(entry.credits)}</span>
              <small className="ledger-meta"><span>{new Date(entry.createdAt).toLocaleString()}</span><span>balance {entry.balanceAfter}</span></small>
              {entry.creemTransactionId && <small className="ledger-creem-id" title={entry.creemTransactionId}>
                <span className="ledger-creem-label">Creem wallet</span> <code>{entry.creemTransactionId}</code>
              </small>}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
