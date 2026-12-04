"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { api } from "@/components/api";
import { BillingPanel, type Billing } from "@/components/dashboard/billing-panel";
import { ConnectClaude } from "@/components/dashboard/connect-claude";

/**
 * Pay to start (lib/creem/paywall.ts): until a new account buys its first pack, every app page shows
 * the packs instead. Creem brings the buyer back to /account?checkout=…, where the panel below waits
 * for the payment and then lets the app through. Without REQUIRE_PURCHASE it renders the page directly.
 * On /account the Claude connector setup stays under the packs, so a creator can connect Claude before
 * buying (the server still refuses edits until the first purchase).
 */
export function PaywallGate({ children }: { children: React.ReactNode }) {
  const [billing, setBilling] = useState<Billing | null>();
  const onAccount = usePathname().startsWith("/account");

  const refresh = useCallback(async () => {
    try {
      setBilling(await api<Billing>("/api/billing"));
    } catch {
      // The page itself shows sign-in and loading errors; edits are still refused on the server.
      setBilling(null);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (billing === undefined) return <p className="muted">Loading…</p>;
  if (!billing?.needsPurchase) return children;
  return (
    <section className="mx-auto max-w-3xl py-6">
      <h1 className="font-display text-[2rem] leading-tight">Choose a pack to start</h1>
      <p className="muted mt-2 mb-6 max-w-[56ch]">
        Atelier edits your own footage into finished reels. Pick a credit pack to open the studio. You pay securely
        with Creem and come straight back here.
      </p>
      <BillingPanel billing={billing} onRefresh={refresh} />
      {onAccount && <div id="connect-claude" className="mt-6"><ConnectClaude /></div>}
    </section>
  );
}
