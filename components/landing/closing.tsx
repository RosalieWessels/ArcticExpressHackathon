import Link from "next/link";
import { Aperture } from "lucide-react";
import { Reveal } from "@/components/reveal";
import { buttonVariants } from "@/components/ui/button";
import { NightSky } from "./night-sky";

export function Closing() {
  return (
    <section className="on-night relative isolate overflow-hidden text-white">
      <NightSky variant="closing" />
      <div className="mx-auto max-w-6xl px-5 pb-16 pt-56 sm:pt-72">
        <Reveal as="h2" className="max-w-[16ch] font-wide text-[clamp(2.4rem,6vw,5rem)] font-[780] leading-[0.95] tracking-[-0.025em]">
          Start with the footage you already have.
        </Reveal>
        <Reveal as="p" delay={120} className="mt-6 max-w-[38ch] text-lg leading-relaxed text-white/80">
          Your story and your style stay yours. The studio does the cutting, rendering and re-rendering.
        </Reveal>
        <Reveal delay={220} className="mt-9 flex flex-wrap gap-3">
          <Link href="/dashboard" className={buttonVariants({ variant: "snow" })}>Start a project</Link>
          <Link href="/onboarding" className={buttonVariants({ variant: "glass" })}>Create a style</Link>
        </Reveal>

        <Reveal as="footer" variant="fade" className="mt-36 flex flex-col gap-6 border-t border-white/15 pt-8 text-sm text-white/60 sm:flex-row sm:items-center sm:justify-between">
          <span className="flex items-center gap-2 font-semiwide font-bold text-white">
            <Aperture size={18} aria-hidden="true" className="text-aurora" />Creator Studio
          </span>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2">
            <Link href="/dashboard" className="hover:text-white">Projects</Link>
            <Link href="/onboarding" className="hover:text-white">Creative profiles</Link>
            <a href="#features" className="hover:text-white">Agents and MCP</a>
          </nav>
          <span>Built at Arctic Express, Helsinki to Lapland</span>
        </Reveal>
      </div>
    </section>
  );
}
