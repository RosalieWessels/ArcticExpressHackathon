"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "@/components/brand/logo";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const homeLinks = [
  { href: "#studio", label: "The studio" },
  { href: "#how", label: "How it works" },
  { href: "#pricing", label: "Pricing" },
];

/** Marketing header for the homepage only; app pages have their own sidebar (components/app-shell.tsx). */
export function SiteHeader() {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 8);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  if (pathname !== "/") return null;

  return (
    <header className={cn(
      "fixed inset-x-0 top-0 z-50 border-b transition-[background-color,border-color,box-shadow] duration-200",
      scrolled
        ? "border-border bg-background/80 shadow-[0_1px_0_rgb(255_255_255/0.6)_inset] backdrop-blur-md backdrop-saturate-150"
        : "border-transparent",
    )}>
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5">
        <Link href="/" aria-label="Atelier home" className="flex shrink-0 items-center rounded-md text-[1.375rem]">
          <Logo height={24} />
        </Link>
        <nav aria-label="Main navigation" className="hidden items-center gap-0.5 text-sm md:flex">
          {homeLinks.map((link) => (
            <Link key={link.href} href={link.href} className="rounded-md px-3 py-1.5 font-medium text-muted-foreground transition-colors hover:bg-ink/[0.045] hover:text-foreground">
              {link.label}
            </Link>
          ))}
        </nav>
        <Link href="/dashboard" className={cn(buttonVariants(), "site-header-cta")}>Open studio</Link>
      </div>
    </header>
  );
}
