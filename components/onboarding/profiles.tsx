"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { CircleCheck, Tag } from "lucide-react";
import { api, json, message } from "@/components/api";
import { Button } from "@/components/ui/button";
import { money, SplitBadge, type SplitStatus, type StyleView } from "@/components/marketplace/style-marketplace";
import type { CreativeProfile } from "@/types";

type PayoutChoice = "none" | "store" | "email";

/** Split status for a listing when the marketplace view is not available. */
function listingStatus(profile: CreativeProfile): SplitStatus {
  if (!profile.listing?.payout) return "not_configured";
  return profile.listing.splitEnabled ? "active" : "pending";
}

function SellStyle({ profile, view, onPublished }: {
  profile: CreativeProfile;
  view?: StyleView;
  onPublished: (view: StyleView) => void;
}) {
  const id = useId();
  const listing = profile.listing;
  // The latest publish result wins over the profile as first loaded, so the form keeps the saved payout.
  const savedPayout = view?.payout ?? listing?.payout;
  const [payout, setPayout] = useState<PayoutChoice>(listing?.payout?.type ?? "none");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  const listed = view
    ? { price: view.price, currency: view.currency, sharePercent: view.sharePercent, status: view.splitStatus }
    : listing ? { price: listing.price, currency: listing.currency, sharePercent: listing.sharePercent, status: listingStatus(profile) } : undefined;

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const price = Math.round(Number(fields.get("price")) * 100);
    const sharePercent = Math.round(Number(fields.get("sharePercent")));
    const reference = String(fields.get("payoutReference") ?? "").trim();
    setError("");
    setSaved(false);
    setPending(true);
    try {
      const result = await api<StyleView>(`/api/styles/${encodeURIComponent(profile.id)}/publish`, json({
        price, sharePercent,
        payoutStoreId: payout === "store" ? reference : undefined,
        payoutEmail: payout === "email" ? reference : undefined,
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
    <div className="sell-style">
      {listed && <p className="listing-state" role="status">
        <Tag size={16} aria-hidden="true" />
        <span>Listed for <strong>{money(listed.price, listed.currency)}</strong> · {listed.sharePercent}% to you</span>
        <SplitBadge status={listed.status} />
      </p>}
      <details>
        <summary>{listed ? "Update listing" : "Sell this style"}</summary>
        <form key={listed ? `${listed.price}-${listed.sharePercent}` : "new"} onSubmit={publish} className="form-stack sell-form">
          <div className="sell-form-row">
            <label>Price (EUR)
              <input name="price" type="number" required min={1} max={1000} step={0.01} inputMode="decimal"
                defaultValue={listed ? (listed.price / 100).toFixed(2) : "9.00"} />
            </label>
            <label>Creator share %
              <input name="sharePercent" type="number" required min={1} max={100} step={1}
                defaultValue={listed?.sharePercent ?? 70} />
            </label>
          </div>
          <fieldset className="payout-choice">
            <legend>Payout for your share (optional)</legend>
            <label><input type="radio" name={`${id}-payout`} checked={payout === "none"} onChange={() => setPayout("none")} /> Set up later</label>
            <label><input type="radio" name={`${id}-payout`} checked={payout === "store"} onChange={() => setPayout("store")} /> Creem store ID</label>
            <label><input type="radio" name={`${id}-payout`} checked={payout === "email"} onChange={() => setPayout("email")} /> Invite by email</label>
          </fieldset>
          {payout === "store" && <label>Creem store ID (sto_…)
            <input key="store" name="payoutReference" required pattern="sto_[A-Za-z0-9]+" placeholder="sto_…" autoComplete="off"
              defaultValue={savedPayout?.type === "store" ? savedPayout.reference : ""} />
          </label>}
          {payout === "email" && <label>Invite by email
            <input key="email" name="payoutReference" type="email" required placeholder="you@example.com" autoComplete="email"
              defaultValue={savedPayout?.type === "email" ? savedPayout.reference : ""} />
          </label>}
          <small>Creem sells each license once and pays your share through a product split, minus Creem&apos;s fees, tax and a 2% split fee.</small>
          {error && <p role="alert" className="error">{error}</p>}
          {saved && <p role="status" className="notice notice-success"><CircleCheck size={18} aria-hidden="true" /> Listing saved.</p>}
          <Button disabled={pending}>{pending ? "Publishing…" : listed ? "Update listing" : "List in marketplace"}</Button>
        </form>
      </details>
    </div>
  );
}

export function Profiles() {
  const [profiles, setProfiles] = useState<CreativeProfile[]>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [views, setViews] = useState<Record<string, StyleView>>({});

  useEffect(() => {
    api<CreativeProfile[]>("/api/profiles").then(setProfiles).catch((failure) => setError(message(failure)));
    // Live split status for listed styles; the listing form still works without it.
    api<{ styles: StyleView[] }>("/api/styles").then(({ styles }) => {
      setViews(Object.fromEntries(styles.filter((style) => style.isAuthor).map((style) => [style.id, style])));
    }).catch(() => {});
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const fields = new FormData(element);
    setError("");
    setPending(true);
    try {
      const profile = await api<CreativeProfile>("/api/profiles", json({
        name: fields.get("name"), description: fields.get("description"),
        traits: String(fields.get("traits") || "").split(",").map((trait) => trait.trim()).filter(Boolean),
      }));
      setProfiles((existing) => [...(existing ?? []), profile]);
      element.reset();
    } catch (failure) {
      setError(message(failure));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <div className="page-head"><h1>Creative profiles</h1></div>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="studio-grid">
        <section className="panel">
          <h2>Your styles</h2>
          {!profiles && !error && <p className="muted">Loading profiles…</p>}
          <ul className="item-list profiles">
            {profiles?.map((profile) => <li key={profile.id}>
              <h3>{profile.name}</h3>
              <p>{profile.description}</p>
              <ul className="traits">{profile.traits.map((trait, index) => <li key={`${trait}-${index}`}>{trait}</li>)}</ul>
              <SellStyle profile={profile} view={views[profile.id]}
                onPublished={(view) => setViews((existing) => ({ ...existing, [view.id]: view }))} />
            </li>)}
          </ul>
        </section>
        <section className="panel">
          <h2>Add a profile</h2>
          <form onSubmit={save} className="form-stack">
            <label>Style name<input name="name" required maxLength={80} /></label>
            <label>Description<textarea name="description" required maxLength={400} rows={3} /></label>
            <label>Traits, separated by commas<input name="traits" placeholder="Patient pacing, natural sound" /></label>
            <Button disabled={pending}>Save profile</Button>
          </form>
        </section>
      </div>
    </>
  );
}
