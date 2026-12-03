"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "@/components/brand/logo";
import { Reveal } from "@/components/reveal";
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
      "fixed inset-x-0 top-0 z-50 border-b transition-colors duration-300",
      scrolled ? "border-border/80 bg-background/85 backdrop-blur-md" : "border-transparent",
    )}>
      <Reveal className="mx-auto flex h-[4.5rem] max-w-6xl items-center justify-between gap-4 px-5">
        <Link href="/" aria-label="Atelier home" className="flex shrink-0 items-center text-[1.45rem]">
          <Logo height={25} />
        </Link>
        <nav aria-label="Main navigation" className="hidden items-center gap-1 text-[0.95rem] md:flex">
          {homeLinks.map((link) => (
            <Link key={link.href} href={link.href} className="rounded-full px-4 py-1.5 text-muted-foreground transition-colors hover:text-foreground">
              {link.label}
            </Link>
          ))}
        </nav>
        <Link href="/dashboard" className={buttonVariants()}>Open studio</Link>
      </Reveal>
    </header>
  );
}
