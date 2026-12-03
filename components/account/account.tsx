"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { ArrowUpRight, Coins, PlugZap, Store, TrendingUp, UserRound } from "lucide-react";
import { api, message } from "@/components/api";
import { Meander } from "@/components/brand/ornaments";
import { BillingPanel, type Billing } from "@/components/dashboard/billing-panel";
import { ConnectClaude } from "@/components/dashboard/connect-claude";
import { EarningsPanel } from "@/components/marketplace/earnings-panel";
import { StyleMarketplace } from "@/components/marketplace/style-marketplace";
import { cn } from "@/lib/utils";

const sections = [
  { id: "billing", label: "Credits", icon: Coins },
  { id: "connect-claude", label: "Connect Claude", icon: PlugZap },
  { id: "marketplace", label: "Style marketplace", icon: Store },
  { id: "earnings", label: "Earnings", icon: TrendingUp },
] as const;

/** Highlights the settings-nav entry for the section under the top of the viewport. Visual only. */
function useActiveSection() {
  const [active, setActive] = useState<string>(sections[0].id);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const visible = sections.filter(({ id }) => (document.getElementById(id)?.offsetHeight ?? 0) > 0);
      let current: string = visible[0]?.id ?? sections[0].id;
      for (const { id } of visible) {
        if ((document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) <= 140) current = id;
      }
      // At the very bottom the last section wins, even when it is too short to reach the top.
      if (visible.length && window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) {
        current = visible[visible.length - 1].id;
      }
      setActive(current);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    // Panels load their data after mount; recompute when the page grows.
    const resize = new ResizeObserver(schedule);
    resize.observe(document.body);
    return () => {
      resize.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return [active, setActive] as const;
}

/** Everything that isn't day-to-day creating: credits, Claude, the style marketplace and earnings. */
export function Account() {
  const [billing, setBilling] = useState<Billing>();
  const [error, setError] = useState("");
  const [active, setActive] = useActiveSection();
  const reduceMotion = useReducedMotion();

  const refresh = useCallback(async () => {
    setBilling(await api<Billing>("/api/billing"));
  }, []);

  useEffect(() => {
    refresh().catch((failure) => setError(message(failure)));
  }, [refresh]);

  return (
    <div className="account-page mx-auto max-w-6xl">
      <header className="account-header">
        <h1 className="font-display text-[clamp(2rem,4vw,2.75rem)] leading-[1.05] tracking-[-0.005em]">Account</h1>
        <p className="mt-2 text-[0.9375rem] text-muted-foreground">Credits, your Claude connector, the style marketplace and what your styles earn.</p>
        <Meander className="mt-5 w-24 opacity-60" />
      </header>

      <div className="account-layout">
        <nav aria-label="On this page" className="account-nav">
          <ul>
            {sections.map(({ id, label, icon: Icon }) => {
              const isActive = active === id;
              return (
                <li key={id}>
                  <a
                    href={`#${id}`}
                    onClick={() => setActive(id)}
                    aria-current={isActive ? "location" : undefined}
                    className={cn("account-nav-link", isActive && "is-active")}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="account-nav-active"
                        className="account-nav-indicator"
                        transition={reduceMotion ? { duration: 0 } : { duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                        aria-hidden="true"
                      />
                    )}
                    <Icon size={16} aria-hidden="true" className="account-nav-icon" />
                    <span className="relative">{label}</span>
                  </a>
                </li>
              );
            })}
            <li className="account-nav-sep" aria-hidden="true" />
            <li>
              <Link href="/onboarding" className="account-nav-link">
                <UserRound size={16} aria-hidden="true" className="account-nav-icon" />
                <span className="relative">Creative profiles</span>
                <ArrowUpRight size={14} aria-hidden="true" className="account-nav-out" />
              </Link>
            </li>
          </ul>
        </nav>

        <div className="account-sections">
          {error && <p role="alert" className="error">{error}</p>}
          {billing && <BillingPanel billing={billing} onRefresh={refresh} />}
          <div id="connect-claude"><ConnectClaude /></div>
          <div id="marketplace"><StyleMarketplace /></div>
          <div id="earnings"><EarningsPanel /></div>
        </div>
      </div>
    </div>
  );
}
