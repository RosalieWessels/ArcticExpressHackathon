"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, Info, Lock, LoaderCircle, LockOpen, Store } from "lucide-react";
import { api, message } from "@/components/api";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { StylePayout } from "@/types";

export type SplitStatus = "active" | "pending" | "not_configured";

/** A style as GET /api/styles returns it. Mirrors the server's StyleView. */
export interface StyleView {
  id: string;
  name: string;
  description: string;
  traits: string[];
  authorName: string;
  /** One-time license price in minor units. */
  price: number;
  currency: string;
  sharePercent: number;
  unlocked: boolean;
  isAuthor: boolean;
  licenseKey?: string;
  splitStatus: SplitStatus;
  /** Only sent to the style's author. */
  payout?: StylePayout | null;
}

interface StylesResponse {
  mode: "mock" | "test" | "live";
  styles: StyleView[];
}

type CheckoutResponse =
  | { mode: "mock"; style: StyleView }
  | { mode: "test" | "live"; requestId: string; checkoutUrl: string; style: StyleView };

/** Fired after a payment is confirmed so marketplace views reload. */
export const billingUpdatedEvent = "creator-studio:billing-updated";

export function money(minorUnits: number, currency: string) {
  return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(minorUnits / 100);
}

export const splitLabels: Record<SplitStatus, string> = {
  active: "Split live in Creem",
  pending: "Split invite pending",
  not_configured: "Split not configured yet",
};

export function SplitBadge({ status }: { status: SplitStatus }) {
  return <span className={`split-badge split-${status.replace("_", "-")}`}><span className="status-dot" aria-hidden="true" />{splitLabels[status]}</span>;
}

export function LicenseKey({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="license-key">
      <span className="sr-only">License key</span>
      <code>{value}</code>
      <button type="button" className="copy-button" onClick={copy} aria-label={copied ? "License key copied" : "Copy license key"}>
        {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
        <span>{copied ? "Copied" : "Copy"}</span>
      </button>
    </div>
  );
}

export function StyleMarketplace({ onStylesChange }: { onStylesChange?: (styles: StyleView[]) => void }) {
  const [data, setData] = useState<StylesResponse>();
  const [error, setError] = useState("");
  const [pendingId, setPendingId] = useState<string>();
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const next = await api<StylesResponse>("/api/styles");
      setData(next);
      onStylesChange?.(next.styles);
    } catch (failure) {
      // A non-JSON reply (e.g. a 404 page) means the marketplace API is not available.
      setError(failure instanceof SyntaxError ? "The style marketplace is not available right now." : message(failure));
    }
  }, [onStylesChange]);

  useEffect(() => {
    load();
    const refresh = () => { load(); };
    window.addEventListener(billingUpdatedEvent, refresh);
    return () => window.removeEventListener(billingUpdatedEvent, refresh);
  }, [load]);

  async function unlock(style: StyleView) {
    setPendingId(style.id);
    setError("");
    setNotice("");
    try {
      const result = await api<CheckoutResponse>(`/api/styles/${encodeURIComponent(style.id)}/checkout`, { method: "POST" });
      if (result.mode !== "mock") {
        window.location.assign(result.checkoutUrl);
        return;
      }
      setNotice(`${result.style.name} unlocked.`);
      await load();
    } catch (failure) {
      setError(message(failure));
    }
    setPendingId(undefined);
  }

  return (
    <section className="panel marketplace-panel" aria-labelledby="marketplace-title">
      <div className="billing-head">
        <div className="section-intro">
          <h2 id="marketplace-title">Style marketplace</h2>
          <p className="muted">Buy a one-time license to edit with another creator&apos;s style. Creem splits every sale and pays the author their share.</p>
        </div>
      </div>

      {error && <p role="alert" className="error">{error}</p>}
      {notice && <p role="status" className="notice notice-success"><LockOpen size={18} aria-hidden="true" /> {notice}</p>}
      {!data && !error && <div className="style-grid" aria-busy="true">
        <p className="sr-only">Loading styles…</p>
        {[0, 1].map((index) => (
          <div key={index} className="style-card style-card-skeleton" aria-hidden="true">
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="h-3 w-1/4" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-9 w-full" />
          </div>
        ))}
      </div>}
      {data?.styles.length === 0 && <p className="marketplace-empty">No styles are listed yet. Sell one of yours from Creative profiles.</p>}

      {data && data.styles.length > 0 && <ul className="style-grid">
        {data.styles.map((style) => (
          <li key={style.id} className={cn("style-card", style.unlocked && !style.isAuthor && "is-unlocked")}>
            <div className="style-card-head">
              <div className="min-w-0">
                <h3>{style.name}</h3>
                <small>by {style.authorName}</small>
              </div>
              <span className="pack-price">{money(style.price, style.currency)}</span>
            </div>
            <p>{style.description}</p>
            {style.traits.length > 0 && <ul className="traits">
              {style.traits.map((trait, index) => <li key={`${trait}-${index}`}>{trait}</li>)}
            </ul>}
            <p className="style-split">
              <small>{style.sharePercent}% of every sale goes to {style.authorName} through a Creem split</small>
              <SplitBadge status={style.splitStatus} />
            </p>
            <div className="style-card-actions">
              {style.isAuthor ? (
                <span className="style-state"><Store size={16} aria-hidden="true" /> Your style</span>
              ) : style.unlocked ? (
                <>
                  <span className="style-state style-unlocked"><LockOpen size={16} aria-hidden="true" /> Unlocked</span>
                  {style.licenseKey && <LicenseKey value={style.licenseKey} />}
                </>
              ) : (
                <Button type="button" disabled={pendingId !== undefined} onClick={() => unlock(style)}>
                  {pendingId === style.id ? <LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> : <Lock size={15} aria-hidden="true" />}
                  {pendingId === style.id ? "Opening checkout…" : `Unlock for ${money(style.price, style.currency)}`}
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>}
      {data?.mode === "mock" && <small className="billing-note"><Info size={14} aria-hidden="true" /> Demo mode: no Creem key is set, so styles unlock without payment.</small>}
      {data?.mode === "test" && <small className="billing-note"><Info size={14} aria-hidden="true" /> Creem test mode: pay with card 4111 1111 1111 1111 with any future date and CVC.</small>}
        {data?.mode === "live" && <small className="billing-note"><Info size={14} aria-hidden="true" /> Secure checkout by Creem. Credits arrive as soon as the payment goes through.</small>}
    </section>
  );
}
