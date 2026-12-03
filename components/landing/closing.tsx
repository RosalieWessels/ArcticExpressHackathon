import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { Column, Laurel, Meander } from "@/components/brand/ornaments";
import { Reveal } from "@/components/reveal";
import { buttonVariants } from "@/components/ui/button";

/** Raphael's School of Athens: a hall of great minds, and a plaque between two columns for the last call to action. */
export function Closing() {
  return (
    <section className="relative overflow-hidden pt-6">
      <Reveal as="figure" variant="fade" className="relative">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/art/school-of-athens.webp"
          alt="Raphael's School of Athens: philosophers gathered under tall arches and columns."
          loading="lazy"
          className="h-[clamp(20rem,46vw,40rem)] w-full object-cover object-[50%_40%] [mask-image:linear-gradient(to_bottom,transparent,black_18%,black_62%,transparent)]"
        />
      </Reveal>

      <div className="relative mx-auto -mt-40 max-w-6xl px-5 sm:-mt-56">
        <div className="relative mx-auto max-w-3xl">
          <Column className="absolute -left-24 bottom-0 hidden h-80 w-16 md:block" />
          <Column className="absolute -right-24 bottom-0 hidden h-80 w-16 md:block" />
          <Reveal variant="rise" className="rounded-[28px] border border-gilt/50 bg-card/95 px-7 py-10 text-center shadow-[0_40px_90px_-50px_rgb(29_25_21/0.55)] backdrop-blur-sm sm:px-14">
            <div className="flex items-center justify-center gap-3" aria-hidden="true">
              <Laurel className="h-6 w-16 -scale-x-100" />
              <Laurel className="h-6 w-16" />
            </div>
            <h2 className="mt-4 font-display text-[clamp(2.2rem,5vw,3.8rem)] leading-[1.02]">Start with the footage you already have.</h2>
            <p className="mx-auto mt-5 max-w-[40ch] text-lg leading-relaxed text-muted-foreground">
              Your story and your style stay yours. The workshop does the cutting, rendering and re-rendering.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Link href="/dashboard" className={buttonVariants()}>Start a project</Link>
              <Link href="/library" className={buttonVariants({ variant: "outline" })}>Add a style</Link>
            </div>
          </Reveal>
        </div>
      </div>

      <footer className="mx-auto mt-14 max-w-6xl px-5 pb-10">
        <Meander />
        <div className="mt-8 flex flex-col gap-6 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <Logo height={20} className="text-xl text-foreground" />
          <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2">
            <Link href="/dashboard" className="hover:text-foreground">Studio</Link>
            <Link href="/ideas" className="hover:text-foreground">Ideas</Link>
            <Link href="/library" className="hover:text-foreground">Style library</Link>
          </nav>
          <span>Built at Arctic Express, Helsinki to Lapland</span>
        </div>
        <p className="mt-6 text-xs text-muted-foreground/80">
          Paintings: Michelangelo, Raphael, Vermeer and Leonardo da Vinci, public domain via Wikimedia Commons.
        </p>
      </footer>
    </section>
  );
}
