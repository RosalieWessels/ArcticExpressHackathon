"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Aperture } from "lucide-react";
import { Reveal } from "@/components/reveal";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const homeLinks = [
  { href: "#how", label: "How it works" },
  { href: "#features", label: "Features" },
  { href: "#pricing", label: "Pricing" },
];
const studioLinks = [
  { href: "/dashboard", label: "Projects" },
  { href: "/library", label: "Style library" },
  { href: "/onboarding", label: "Creative profiles" },
];

export function SiteHeader() {
  const pathname = usePathname();
  const isHome = pathname === "/";
  const [overSky, setOverSky] = useState(isHome);
  const [scrolled, setScrolled] = useState(false);

  // On the homepage the header sits on the night sky until the hero scrolls past.
  useEffect(() => {
    if (!isHome) {
      setOverSky(false);
      return;
    }
    const update = () => {
      const hero = document.getElementById("hero");
      // Switch to the light header once the bright horizon (bottom of the hero) reaches it.
      const limit = hero ? hero.offsetHeight - 320 : 400;
      setOverSky(window.scrollY < limit);
      setScrolled(window.scrollY > 8);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [isHome]);

  const links = isHome ? homeLinks : studioLinks;

  return (
    <header
      className={cn(
        "fixed inset-x-0 top-0 z-50 transition-colors duration-300",
        overSky
          ? cn("on-night border-b text-white", scrolled ? "border-white/10 bg-night-deep/55 backdrop-blur-md" : "border-transparent")
          : "border-b border-border/70 bg-snow/80 text-ink backdrop-blur-md",
      )}
    >
      <Reveal className="mx-auto flex h-[4.5rem] max-w-6xl items-center justify-between gap-4 px-5">
        <Link href="/" className="flex shrink-0 items-center gap-2.5 font-semiwide text-[1.05rem] font-bold tracking-[-0.01em]">
          <Aperture size={22} aria-hidden="true" className={overSky ? "text-aurora" : "text-cobalt"} />
          Creator Studio
        </Link>
        <nav
          aria-label="Main navigation"
          className={cn(
            "hidden items-center gap-1 rounded-full border p-1 text-[0.94rem] md:flex",
            overSky ? "border-white/15 bg-white/[0.07] backdrop-blur-md" : "border-border bg-card",
          )}
        >
          {links.map((link) => {
            const active = !isHome && pathname.startsWith(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "rounded-full px-4 py-1.5 transition-colors",
                  overSky ? "text-white/80 hover:bg-white/10 hover:text-white" : "text-muted-foreground hover:bg-secondary hover:text-ink",
                  active && "bg-secondary text-ink",
                )}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>
        {isHome ? (
          <Link href="/dashboard" className={buttonVariants({ variant: overSky ? "snow" : "default" })}>Open studio</Link>
        ) : (
          <Link href="/" className="text-[0.94rem] text-muted-foreground hover:text-ink">Home</Link>
        )}
      </Reveal>
    </header>
  );
}
