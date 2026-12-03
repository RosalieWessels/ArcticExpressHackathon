"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { api, message } from "@/components/api";
import { BillingPanel, type Billing } from "@/components/dashboard/billing-panel";
import { ConnectClaude } from "@/components/dashboard/connect-claude";
import { EarningsPanel } from "@/components/marketplace/earnings-panel";
import { StyleMarketplace } from "@/components/marketplace/style-marketplace";

/** Everything that isn't day-to-day creating: credits, Claude, the style marketplace and earnings. */
export function Account() {
  const [billing, setBilling] = useState<Billing>();
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setBilling(await api<Billing>("/api/billing"));
  }, []);

  useEffect(() => {
    refresh().catch((failure) => setError(message(failure)));
  }, [refresh]);

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="font-wide text-[clamp(2rem,4vw,3rem)] font-[780] leading-[1.05] tracking-[-0.02em]">Account</h1>
      <nav aria-label="On this page" className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
        <a href="#billing" className="hover:text-ink">Credits</a>
        <a href="#connect-claude" className="hover:text-ink">Connect Claude</a>
        <a href="#marketplace" className="hover:text-ink">Style marketplace</a>
        <a href="#earnings" className="hover:text-ink">Earnings</a>
        <Link href="/onboarding" className="hover:text-ink">Creative profiles</Link>
      </nav>
      {error && <p role="alert" className="error mt-6">{error}</p>}
      {billing && <BillingPanel billing={billing} onRefresh={refresh} />}
      <div id="connect-claude"><ConnectClaude /></div>
      <div id="marketplace"><StyleMarketplace /></div>
      <div id="earnings"><EarningsPanel /></div>
    </div>
  );
}
