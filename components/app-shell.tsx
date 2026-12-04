"use client";

import { useCallback, useEffect, useState } from "react";
import { editCredits } from "@/lib/creem/catalog";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChartColumn, Clapperboard, Coins, Film, Handshake, House, Library, Lightbulb, Network, Search, UserRound, type LucideIcon } from "lucide-react";
import { api } from "@/components/api";
import { Logo } from "@/components/brand/logo";
import { CommandPalette, useGoShortcuts } from "@/components/command-palette";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

type NavItem = { href: string; label: string; icon: LucideIcon; keys?: string };

/* Grouped like a gallery floor plan: where you make things, what you keep, what you learn. */
const sections: { label: string; items: NavItem[] }[] = [
  {
    label: "Create",
    items: [
      { href: "/dashboard", label: "Home", icon: House, keys: "G H" },
      { href: "/projects", label: "Projects", icon: Clapperboard, keys: "G P" },
      { href: "/ideas", label: "Ideas", icon: Lightbulb, keys: "G I" },
    ],
  },
  {
    label: "Library",
    items: [
      { href: "/content", label: "Content library", icon: Film, keys: "G C" },
      { href: "/library", label: "Style library", icon: Library, keys: "G S" },
    ],
  },
  {
    label: "Insights",
    items: [
      { href: "/gaps", label: "Content gaps", icon: Network, keys: "G G" },
      { href: "/brands", label: "Brand deals", icon: Handshake, keys: "G B" },
    ],
  },
];

const accountItem: NavItem = { href: "/account", label: "Account", icon: UserRound };
/** Only shown to admins (ADMIN_EMAILS); the API refuses everyone else anyway. */
const adminSection = { label: "Admin", items: [{ href: "/admin", label: "Analytics", icon: ChartColumn }] };

function NavLink({ item, active, compact, layoutId, reduceMotion }: {
  item: NavItem; active: boolean; compact?: boolean; layoutId: string; reduceMotion: boolean;
}) {
  const { href, label, icon: Icon, keys } = item;
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group relative flex shrink-0 items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm transition-colors",
        active ? "font-medium text-foreground" : "text-muted-foreground hover:bg-black/[0.035] hover:text-foreground",
      )}
    >
      {active && (
        <motion.span
          layoutId={layoutId}
          transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 520, damping: 42 }}
          className="absolute inset-0 rounded-md bg-card shadow-[0_0_0_1px_var(--hairline),0_1px_2px_rgb(23_20_15/0.06)]"
          aria-hidden="true"
        />
      )}
      <Icon size={16} strokeWidth={active ? 2 : 1.75} aria-hidden="true" className="relative shrink-0" />
      <span className={cn("relative truncate", compact && "max-sm:sr-only")}>{label}</span>
      {!compact && keys && (
        <span className="relative ml-auto text-[0.6875rem] tracking-wide text-muted-foreground/70 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true">
          {keys}
        </span>
      )}
    </Link>
  );
}

/** App pages: a slim sidebar instead of the marketing header. Pricing and Claude live under Account. */
export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const reduceMotion = useReducedMotion() ?? false;
  const [credits, setCredits] = useState<number>();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [admin, setAdmin] = useState(false);
  const openPalette = useCallback(() => setPaletteOpen(true), []);
  useGoShortcuts(openPalette);

  useEffect(() => {
    api<{ credits: number }>("/api/billing").then((billing) => setCredits(billing.credits)).catch(() => undefined);
  }, [pathname]);

  useEffect(() => {
    api<{ admin: boolean }>("/api/admin/access").then((access) => setAdmin(access.admin)).catch(() => undefined);
  }, []);

  const navSections = admin ? [...sections, adminSection] : sections;
  const mobileItems = [...navSections.flatMap((section) => section.items), accountItem];

  const isActive = (href: string) => pathname === href || (href !== "/dashboard" && pathname.startsWith(href));
  const inStudio = pathname.startsWith("/projects/");

  return (
    <div className="min-h-screen bg-background text-foreground lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]">
      {/* Desktop sidebar */}
      <aside className="app-sidebar sticky top-0 hidden h-screen flex-col border-r border-border px-3 pb-3 pt-4 lg:flex">
        <Link href="/" aria-label="Atelier home" className="w-fit rounded-md px-2 text-[1.2rem]">
          <Logo height={20} />
        </Link>

        <button
          type="button"
          onClick={openPalette}
          className="mt-5 flex h-9 w-full items-center gap-2 rounded-md border border-border bg-card px-2.5 text-sm text-muted-foreground shadow-xs transition-colors hover:border-input hover:text-foreground"
        >
          <Search size={15} aria-hidden="true" />
          <span>Search</span>
          <span className="ml-auto flex items-center gap-0.5" aria-hidden="true">
            <kbd className="kbd">⌘</kbd><kbd className="kbd">K</kbd>
          </span>
        </button>

        <nav aria-label="App" className="mt-5 flex flex-1 flex-col gap-5 overflow-y-auto">
          {navSections.map((section) => (
            <div key={section.label}>
              <p className="mb-1 px-2.5 text-[0.75rem] font-medium text-muted-foreground/80">{section.label}</p>
              <ul className="grid gap-0.5">
                {section.items.map((item) => (
                  <li key={item.href}>
                    <NavLink item={item} active={isActive(item.href)} layoutId="nav-active" reduceMotion={reduceMotion} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <div className="grid gap-2 border-t border-border pt-3">
          <AnimatePresence initial={false}>
            {credits !== undefined && (
              <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Link
                      href="/account#billing"
                      className="group flex items-center gap-2.5 rounded-lg border border-border bg-card px-3 py-2 shadow-xs transition-colors hover:border-gilt/50"
                    >
                      <span className="grid size-7 place-items-center rounded-md bg-lamp/15 text-ochre" aria-hidden="true">
                        <Coins size={15} />
                      </span>
                      <span className="grid leading-tight">
                        <span className="text-[0.75rem] text-muted-foreground">Credits</span>
                        <span className="font-display text-[1.15rem] tabular-nums text-foreground">{credits}</span>
                      </span>
                      <span className="ml-auto text-[0.75rem] font-medium text-ochre opacity-80 group-hover:opacity-100">Top up</span>
                    </Link>
                  </TooltipTrigger>
                  <TooltipContent side="right">One edit or revision uses {editCredits} credits</TooltipContent>
                </Tooltip>
              </motion.div>
            )}
          </AnimatePresence>
          <NavLink item={accountItem} active={isActive("/account")} layoutId="nav-active" reduceMotion={reduceMotion} />
        </div>
      </aside>

      {/* Mobile and tablet top bar */}
      <header className="sticky top-0 z-40 border-b border-border bg-background/85 backdrop-blur-md lg:hidden">
        <div className="flex h-14 items-center gap-3 px-4">
          <Link href="/" aria-label="Atelier home" className="shrink-0 text-lg"><Logo height={20} /></Link>
          <div className="ml-auto flex items-center gap-2">
            {credits !== undefined && (
              <Link href="/account#billing" className="flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-2.5 text-sm shadow-xs">
                <Coins size={14} className="text-ochre" aria-hidden="true" />
                <span className="font-medium tabular-nums">{credits}</span>
                <span className="sr-only">credits</span>
              </Link>
            )}
            <button type="button" onClick={openPalette} aria-label="Search" className="grid size-9 place-items-center rounded-md border border-border bg-card shadow-xs">
              <Search size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
        <nav aria-label="App sections" className="flex gap-1 overflow-x-auto px-3 pb-2">
          {mobileItems.map((item) => (
            <NavLink key={item.href} item={item} active={isActive(item.href)} compact layoutId="nav-active-mobile" reduceMotion={reduceMotion} />
          ))}
        </nav>
      </header>

      <main id="main" className={cn("min-w-0", inStudio ? "p-3 sm:p-4" : "px-5 py-8 sm:px-8 lg:px-12 lg:py-12")}>
        <motion.div
          key={inStudio ? "studio" : pathname}
          initial={reduceMotion ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
        >
          {children}
        </motion.div>
      </main>

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  );
}
