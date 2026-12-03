"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Clapperboard, Film, House, Library, Lightbulb, Network, UserRound } from "lucide-react";
import { api } from "@/components/api";
import { Logo } from "@/components/brand/logo";
import { cn } from "@/lib/utils";

const nav = [
  { href: "/dashboard", label: "Home", icon: House },
  { href: "/projects", label: "Projects", icon: Clapperboard },
  { href: "/content", label: "Content library", icon: Film },
  { href: "/ideas", label: "Ideas", icon: Lightbulb },
  { href: "/gaps", label: "Content gaps", icon: Network },
  { href: "/library", label: "Style library", icon: Library },
];

/** App pages: a slim sidebar instead of the marketing header. Pricing, Claude and the marketplace live under Account. */
export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [credits, setCredits] = useState<number>();

  useEffect(() => {
    api<{ credits: number }>("/api/billing").then((billing) => setCredits(billing.credits)).catch(() => undefined);
  }, [pathname]);

  const isActive = (href: string) => pathname === href || (href !== "/dashboard" && pathname.startsWith(href));
  const inStudio = pathname.startsWith("/projects/");

  return (
    <div className="min-h-screen bg-background text-foreground lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="sticky top-0 z-40 flex items-center gap-4 border-b border-border bg-background/85 px-4 py-3 backdrop-blur-md lg:h-screen lg:flex-col lg:items-stretch lg:gap-0 lg:border-b-0 lg:border-r lg:px-4 lg:py-6">
        <Link href="/" aria-label="Atelier home" className="shrink-0 px-2 text-lg lg:mb-8">
          <Logo height={22} />
        </Link>
        <nav aria-label="App" className="flex flex-1 gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
          {nav.map(({ href, label, icon: Icon }) => {
            const active = isActive(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex shrink-0 items-center gap-3 rounded-xl px-3 py-2 text-[0.95rem] transition-colors",
                  active ? "bg-secondary font-semibold text-foreground" : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
                )}
              >
                <Icon size={18} aria-hidden="true" className="shrink-0" />
                <span className="hidden sm:inline">{label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="flex items-center gap-2 lg:flex-col lg:items-stretch lg:gap-1 lg:border-t lg:border-border lg:pt-4">
          {credits !== undefined && (
            <Link href="/account#billing" className="hidden rounded-xl px-3 py-2 text-sm text-muted-foreground hover:bg-secondary/60 hover:text-foreground lg:block">
              <span className="font-semibold tabular-nums text-foreground">{credits}</span> credits
            </Link>
          )}
          <Link
            href="/account"
            aria-current={isActive("/account") ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-xl px-3 py-2 text-[0.95rem] transition-colors",
              isActive("/account") ? "bg-secondary font-semibold text-foreground" : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
            )}
          >
            <UserRound size={18} aria-hidden="true" />
            <span className="hidden sm:inline">Account</span>
          </Link>
        </div>
      </aside>
      <main id="main" className={cn("min-w-0", inStudio ? "p-3 sm:p-5" : "px-5 py-10 sm:px-10 lg:py-14")}>
        {children}
      </main>
    </div>
  );
}
