"use client";

import { usePathname } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { AuthGate } from "@/components/auth-gate";

/**
 * The homepage is full-bleed and public, under the marketing header. Every other route is an app page:
 * the sidebar shell plus the sign-in gate, so new app pages need no wrapper of their own.
 */
export function PageShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname === "/") return <main id="main">{children}</main>;
  return (
    <AppShell>
      <AuthGate>{children}</AuthGate>
    </AppShell>
  );
}
