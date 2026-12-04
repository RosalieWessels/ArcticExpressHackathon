"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { CircleCheck, Loader2 } from "lucide-react";
import { api, json, message } from "@/components/api";
import { Button } from "@/components/ui/button";
import type { StylePayout } from "@/types";
import type { StyleView } from "./style-marketplace";

/** A video the seller may show buyers. Mirrors the server's SampleOption. */
export interface SampleOption {
  id: string;
  label: string;
  kind: "edit" | "upload";
  createdAt?: string;
}

/** GET /api/styles/sell-options */
export interface SellOptions {
  samples: SampleOption[];
  accountEmail: string | null;
  /** Atelier's fixed author share. */
  sharePercent: number;
  currency: string;
}

export function useSellOptions() {
  const [options, setOptions] = useState<SellOptions>();
  const [error, setError] = useState("");
  useEffect(() => {
    api<SellOptions>("/api/styles/sell-options").then(setOptions).catch((failure) => setError(message(failure)));
  }, []);
  return { options, error };
}

/** The listing as saved, from the author's marketplace view or the profile. */
export interface CurrentListing {
  price: number;
  payout: StylePayout | null;
  sampleAssetId?: string;
}

const kindLabel = { edit: "Finished edit", upload: "Your upload" } as const;

/**
 * Lists a creative profile in the marketplace. The seller picks a sample reel from their own videos, a
 * price, and where Creem pays them. Atelier fixes the author share.
 */
export function SellStyleForm({ profileId, current, options, onPublished }: {
  profileId: string;
  current?: CurrentListing;
  options: SellOptions;
  onPublished: (view: StyleView) => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const savedStore = current?.payout?.type === "store" ? current.payout.reference : "";
  const savedEmail = current?.payout?.type === "email" ? current.payout.reference : "";
  const noSamples = options.samples.length === 0;

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const storeId = String(fields.get("payoutStoreId") ?? "").trim();
    const email = String(fields.get("payoutEmail") ?? "").trim();
    setError("");
    setSaved(false);
    if (!storeId && !email) {
      setError("Add the email Creem should send your payout invite to.");
      return;
    }
    setPending(true);
    try {
      const result = await api<StyleView>(`/api/styles/${encodeURIComponent(profileId)}/publish`, json({
        price: Math.round(Number(fields.get("price")) * 100),
        sampleAssetId: fields.get("sampleAssetId"),
        payoutStoreId: storeId || undefined,
        payoutEmail: storeId ? undefined : email,
      }));
      onPublished(result);
      setSaved(true);
    } catch (failure) {
      setError(message(failure));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={publish} className="form-stack sell-form">
      {noSamples ? (
        <div className="sell-empty">
          <strong>Add a sample reel first</strong>
          <p>
            Buyers watch a sample before they pay. Finish an edit in one of your <Link href="/projects">projects</Link>, or
            upload one of your own reels to the <Link href="/library">Style library</Link>, then come back.
          </p>
        </div>
      ) : (
        <label>Sample reel
          <select name="sampleAssetId" required defaultValue={current?.sampleAssetId ?? options.samples[0]?.id}>
            {options.samples.map((sample) => (
              <option key={sample.id} value={sample.id}>{kindLabel[sample.kind]}: {sample.label}</option>
            ))}
          </select>
        </label>
      )}
      <label>Price ({options.currency})
        <input name="price" type="number" required min={1} max={1000} step={0.01} inputMode="decimal"
          defaultValue={current ? (current.price / 100).toFixed(2) : "9.00"} />
      </label>
      <label>Payout email
        <input name="payoutEmail" type="email" placeholder="you@example.com" autoComplete="email"
          defaultValue={savedEmail || options.accountEmail || ""} />
      </label>
      <details className="sell-advanced" open={Boolean(savedStore)}>
        <summary>Already sell on Creem? Pay my store instead</summary>
        <label>Creem store ID
          <input name="payoutStoreId" pattern="sto_[A-Za-z0-9]+" placeholder="sto_…" autoComplete="off" defaultValue={savedStore} />
        </label>
      </details>
      <small className="sell-hint">
        You get {options.sharePercent}% of every sale, after Creem&apos;s fees, tax and a 2% split fee. Creem emails you an invite
        to receive payouts. Buyers can unlock your style once you accept it.
      </small>
      {error && <p role="alert" className="error">{error}</p>}
      {saved && <p role="status" className="notice notice-success"><CircleCheck size={18} aria-hidden="true" /> Listing saved.</p>}
      <Button disabled={pending || noSamples}>
        {pending && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}
        {pending ? "Publishing…" : current ? "Update listing" : "List in marketplace"}
      </Button>
    </form>
  );
}
