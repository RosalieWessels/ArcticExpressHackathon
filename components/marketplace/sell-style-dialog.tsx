"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Store } from "lucide-react";
import { api, message } from "@/components/api";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import type { CreativeProfile } from "@/types";
import { SellStyleForm, type SellOptions } from "./sell-style-form";
import { billingUpdatedEvent, type StyleView } from "./style-marketplace";

/** "Sell your style" on the marketplace page: pick one of your creative profiles and list it. */
export function SellStyleDialog() {
  const [open, setOpen] = useState(false);
  const [profiles, setProfiles] = useState<CreativeProfile[]>();
  const [options, setOptions] = useState<SellOptions>();
  const [error, setError] = useState("");
  const [profileId, setProfileId] = useState("");

  // Load fresh each time the dialog opens, so a new edit or profile shows up.
  useEffect(() => {
    if (!open) return;
    let active = true;
    setError("");
    Promise.all([api<CreativeProfile[]>("/api/profiles"), api<SellOptions>("/api/styles/sell-options")])
      .then(([nextProfiles, nextOptions]) => {
        if (!active) return;
        setProfiles(nextProfiles);
        setOptions(nextOptions);
        setProfileId((selected) => selected && nextProfiles.some((profile) => profile.id === selected)
          ? selected : (nextProfiles.find((profile) => !profile.listing) ?? nextProfiles[0])?.id ?? "");
      })
      .catch((failure) => { if (active) setError(message(failure)); });
    return () => { active = false; };
  }, [open]);

  const profile = profiles?.find((candidate) => candidate.id === profileId);

  function published(view: StyleView) {
    setProfiles((existing) => existing?.map((candidate) => candidate.id === view.id
      ? { ...candidate, listing: { ...candidate.listing!, price: view.price, payout: view.payout ?? null, sampleAssetId: view.sampleAssetId } }
      : candidate));
    window.dispatchEvent(new Event(billingUpdatedEvent));
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button><Store size={15} aria-hidden="true" /> Sell your style</Button>
      </DialogTrigger>
      <DialogContent className="sell-dialog">
        <DialogHeader>
          <DialogTitle>Sell your style</DialogTitle>
          <DialogDescription>
            Other creators buy a one-time license to edit with it. Creem pays your share of every sale.
          </DialogDescription>
        </DialogHeader>
        {error && <p role="alert" className="error">{error}</p>}
        {!error && (!profiles || !options) && <div className="grid gap-3" aria-busy="true">
          <Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-2/3" />
        </div>}
        {profiles && options && profiles.length === 0 && (
          <div className="sell-empty">
            <strong>Describe your style first</strong>
            <p>A style is a creative profile: its name, what it feels like and the traits that define it.</p>
            <Link href="/onboarding" className={buttonVariants({ variant: "outline" })}>Create a creative profile</Link>
          </div>
        )}
        {profiles && options && profiles.length > 0 && (
          <div className="form-stack">
            <label>Style
              <select value={profileId} onChange={(event) => setProfileId(event.target.value)}>
                {profiles.map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>{candidate.name}{candidate.listing ? " (listed)" : ""}</option>
                ))}
              </select>
            </label>
            {profile && <p className="sell-hint">{profile.description}</p>}
            {profile && <SellStyleForm key={profile.id} profileId={profile.id} options={options} onPublished={published}
              current={profile.listing && { price: profile.listing.price, payout: profile.listing.payout, sampleAssetId: profile.listing.sampleAssetId }} />}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
