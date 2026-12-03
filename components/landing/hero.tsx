import Link from "next/link";
import { Reveal } from "@/components/reveal";
import { buttonVariants } from "@/components/ui/button";
import { Horizon } from "./horizon";
import { NightSky } from "./night-sky";
import { StudioWindow } from "./studio-window";

const lines = ["Your story.", "Your style.", "Your creativity."];

export function Hero() {
  return (
    <section id="hero" className="on-night relative isolate overflow-hidden text-white">
      <NightSky />

      <div className="relative mx-auto max-w-6xl px-5 pt-32 sm:pt-40">
        <h1 className="font-wide text-[clamp(2.9rem,8.6vw,7.25rem)] font-[780] leading-[0.92] tracking-[-0.025em] [text-shadow:0_2px_40px_rgb(4_10_29/0.35)]">
          {lines.map((line, index) => (
            <Reveal key={line} as="span" variant="line" delay={150 + index * 120} className="line-mask">
              <span>{line} </span>
            </Reveal>
          ))}
        </h1>
        <Reveal as="p" delay={520} className="mt-8 max-w-[34rem] text-lg leading-relaxed text-white/80 sm:text-xl">
          We handle the production. Upload your footage and a few videos whose style you love, say how the cut should feel, then review every version.
        </Reveal>
        <Reveal delay={620} className="mt-9 flex flex-wrap gap-3">
          <Link href="/dashboard" className={buttonVariants({ variant: "snow" })}>Start a project</Link>
          <Link href="#how" className={buttonVariants({ variant: "glass" })}>See how it works</Link>
        </Reveal>
      </div>

      {/* The studio window stands on the snowfield, the horizon crossing behind it. */}
      <div className="relative mt-14 sm:mt-16">
        <Horizon className="bottom-0 top-[34%]" />
        <div className="relative mx-auto max-w-6xl px-5">
          {/* Rises on load, right after the copy, rather than waiting to be scrolled to. */}
          <Reveal variant="rise" eager delay={720}>
            <StudioWindow />
          </Reveal>
          <Reveal as="p" variant="fade" delay={300} className="mt-6 pb-20 text-center text-[0.95rem] text-ink/70 sm:pb-24">
            Direct edits from the studio, from Claude, or from any MCP client.
          </Reveal>
        </div>
      </div>
    </section>
  );
}
