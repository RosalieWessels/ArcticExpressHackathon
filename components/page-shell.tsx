"use client";

import { usePathname } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { AuthGate } from "@/components/auth-gate";
import { PaywallGate } from "@/components/paywall-gate";

/**
 * The homepage is full-bleed and public, under the marketing header. Every other route is an app page:
 * the sidebar shell plus the sign-in gate and, when REQUIRE_PURCHASE is on, the pay-to-start gate,
 * so new app pages need no wrapper of their own.
 */
export function PageShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname === "/") return <main id="main">{children}</main>;
  return (
    <AppShell>
      <AuthGate><PaywallGate>{children}</PaywallGate></AuthGate>
    </AppShell>
  );
}
