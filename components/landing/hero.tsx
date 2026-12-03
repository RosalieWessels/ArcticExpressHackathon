"use client";

import Link from "next/link";
import { motion, MotionConfig } from "motion/react";
import { Meander } from "@/components/brand/ornaments";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Showpiece } from "./showpiece";
import { StudioWindow } from "./studio-window";

// Two lines on wider screens, one phrase per line on phones.
const wideLines = ["Your story. Your style.", "Your creativity."];
const narrowLines = ["Your story.", "Your style.", "Your creativity."];

const ease = [0.16, 1, 0.3, 1] as const;

/*
  The hero is the painting: Michelangelo's two hands, full screen, with the headline in ink on a limestone vignette.
  One orchestrated entrance: the headline lines rise, then the subline and buttons, then the painting settles
  behind them and the hand labels and plaque appear. Reduced motion keeps the fades and drops the movement.
  The image and its labels share one wrapper, sized to cover the screen and shifted so the touch point
  (41.5% across, 73% down the image) sits at the centre. Labels are placed in image percentages, so they
  stay on the hands at every screen size.
*/
export function Hero() {
  return (
    <MotionConfig reducedMotion="user">
      <section id="hero" className="relative isolate flex min-h-[100svh] flex-col overflow-hidden">
        <motion.div
          className="absolute inset-0 -z-10"
          initial={{ opacity: 0, scale: 1.045 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ opacity: { duration: 1.1, delay: 0.55, ease: "easeOut" }, scale: { duration: 2.2, delay: 0.55, ease } }}
        >
          <div className="absolute bottom-0 left-1/2 aspect-[2537/991] h-[max(100%,49vw)] -translate-x-[41.5%]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/art/creation-hero.webp"
              alt="The hands of Adam and God reaching toward each other, from Michelangelo's Creation of Adam."
              className="size-full"
              fetchPriority="high"
            />
            <HandLabel side="left" className="right-[62%] top-[79%]">You: the idea</HandLabel>
            <HandLabel side="right" className="left-[44.5%] top-[81%]">Atelier: the craft</HandLabel>
          </div>
        </motion.div>
        {/* Limestone vignette behind the type, and a soft edge into the page below. */}
        <div className="hero-scrim pointer-events-none absolute inset-0 -z-10" aria-hidden="true" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-28 bg-gradient-to-t from-background to-transparent" aria-hidden="true" />

        <div className="mx-auto w-full max-w-6xl px-5 pt-28 text-center sm:pt-36">
          <h1 aria-label="Your story. Your style. Your creativity." className="font-display text-[clamp(2.75rem,6.2vw,5.75rem)] leading-[1.0] tracking-[-0.018em] text-foreground">
            {[{ lines: narrowLines, className: "sm:hidden" }, { lines: wideLines, className: "hidden sm:block" }].map((group) => (
              <span key={group.className} aria-hidden="true" className={group.className}>
                {group.lines.map((line, index) => (
                  <span key={line} className="hero-line">
                    <motion.span
                      initial={{ y: "105%", opacity: 0 }}
                      animate={{ y: "0%", opacity: 1 }}
                      transition={{ duration: 0.85, delay: 0.1 + index * 0.1, ease }}
                    >
                      {line}
                    </motion.span>
                  </span>
                ))}
              </span>
            ))}
          </h1>
          <motion.p
            className="mx-auto mt-6 max-w-[44ch] text-balance text-[1.0625rem] leading-relaxed text-ink/85 sm:text-lg"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.42, ease }}
          >
            Bring your footage and the reels whose style you love. We handle the production.
          </motion.p>
          <motion.div
            className="mt-8 flex flex-wrap items-center justify-center gap-3"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.52, ease }}
          >
            <Link href="/dashboard" className={cn(buttonVariants(), "landing-cta")}>Start a project</Link>
            <Link href="#how" className={cn(buttonVariants({ variant: "outline" }), "landing-cta")}>See how it works</Link>
          </motion.div>
        </div>

        {/* Phones: the hand labels sit in an inset row so nothing is clipped. */}
        <motion.div
          className="absolute inset-x-4 top-[80%] flex justify-between text-[0.8125rem] font-medium text-ink sm:hidden"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.5, delay: 1.3 }}
        >
          <span className="rounded-md border border-border bg-card/95 px-2.5 py-1 shadow-xs">You: the idea</span>
          <span className="rounded-md border border-border bg-card/95 px-2.5 py-1 shadow-xs">Atelier: the craft</span>
        </motion.div>

        <motion.div
          className="mt-auto flex justify-end px-5 pb-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.5, delay: 1.4 }}
        >
          <p className="museum-plaque px-3 py-2 text-left text-xs leading-snug text-ink">
            <span className="block font-medium">Michelangelo</span>
            <span className="block"><span className="italic">The Creation of Adam</span>, about 1512</span>
            <span className="block text-muted-foreground">Sistine Chapel</span>
          </p>
        </motion.div>
      </section>
    </MotionConfig>
  );
}

function HandLabel({ children, className, side }: { children: React.ReactNode; className: string; side: "left" | "right" }) {
  const line = <span className="h-px w-8 bg-gilt sm:w-12" aria-hidden="true" />;
  const chip = <span className="whitespace-nowrap rounded-md border border-border bg-card/95 px-2.5 py-1 shadow-xs">{children}</span>;
  return (
    <motion.div
      className={`absolute hidden items-center gap-2 text-[0.8125rem] font-medium text-ink sm:flex ${className}`}
      initial={{ opacity: 0, x: side === "left" ? -6 : 6 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.5, delay: 1.3, ease }}
    >
      {side === "left" ? <>{chip}{line}</> : <>{line}{chip}</>}
    </motion.div>
  );
}

/** The studio itself, hung on a white gallery wall: the raw take beside the edit. */
export function StudioShowcase() {
  return (
    <section id="studio" className="mx-auto max-w-6xl px-5 pb-16 pt-12 sm:pb-24 sm:pt-16">
      <div className="mx-auto max-w-3xl text-center">
        <Meander className="mx-auto mb-8 w-24 opacity-80" />
        <h2 className="landing-h2">The studio</h2>
        <p className="landing-lede mx-auto mt-5">
          Bring your footage and a few reels whose style you love, and say how the cut should feel. Your raw take sits on the left, the edit on the right, with every version around them.
        </p>
      </div>
      <Showpiece className="gilt-edge mt-12 rounded-2xl p-1.5 sm:p-2">
        <StudioWindow />
      </Showpiece>
      <p className="mt-5 text-center text-sm text-muted-foreground">
        Direct edits from the studio, from Claude, or from any MCP client.
      </p>
    </section>
  );
}
