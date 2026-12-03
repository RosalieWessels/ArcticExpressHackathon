"use client";

import { usePathname } from "next/navigation";
import { AuthGate } from "@/components/auth-gate";

/**
 * The homepage is full-bleed and public. Every other route gets the app shell (padding below the fixed header)
 * and the sign-in gate, so new app pages need no wrapper of their own.
 */
export function PageShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname === "/") return children;
  return (
    <div className="shell">
      <AuthGate>{children}</AuthGate>
    </div>
  );
}
