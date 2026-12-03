import Link from "next/link";
import { Meander } from "@/components/brand/ornaments";
import { Reveal } from "@/components/reveal";
import { buttonVariants } from "@/components/ui/button";
import { StudioWindow } from "./studio-window";

// Two lines on wider screens, one phrase per line on phones.
const wideLines = ["Your story. Your style.", "Your creativity."];
const narrowLines = ["Your story.", "Your style.", "Your creativity."];

/*
  The hero is the painting: Michelangelo's two hands, full screen, with the headline in ink on the plaster sky.
  The image and its labels share one wrapper, sized to cover the screen and shifted so the touch point
  (41.5% across, 73% down the image) sits at the centre. Labels are placed in image percentages, so they
  stay on the hands at every screen size.
*/
export function Hero() {
  return (
    <section id="hero" className="relative isolate flex min-h-[100svh] flex-col overflow-hidden">
      <Reveal variant="fade" delay={100} className="absolute inset-0 -z-10">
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
        {/* Plaster wash behind the text, and a soft edge into the page below. */}
        <div className="absolute inset-x-0 top-0 h-[58%] bg-gradient-to-b from-snow/90 via-snow/55 to-transparent" aria-hidden="true" />
        <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-snow to-transparent" aria-hidden="true" />
      </Reveal>

      <div className="mx-auto w-full max-w-6xl px-5 pt-28 text-center sm:pt-32">
        <h1 aria-label="Your story. Your style. Your creativity." className="font-display text-[clamp(2.7rem,5.6vw,5.3rem)] leading-[1.02]">
          {[{ lines: narrowLines, className: "sm:hidden" }, { lines: wideLines, className: "hidden sm:block" }].map((group) => (
            <span key={group.className} aria-hidden="true" className={group.className}>
              {group.lines.map((line, index) => (
                <Reveal key={line} as="span" variant="line" delay={250 + index * 120} className="line-mask">
                  <span>{line} </span>
                </Reveal>
              ))}
            </span>
          ))}
        </h1>
        <Reveal delay={560} className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-3">
          <p className="text-lg text-ink/80 sm:text-xl">We handle the production.</p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link href="/dashboard" className={buttonVariants()}>Start a project</Link>
            <Link href="#how" className={buttonVariants({ variant: "outline" })}>See how it works</Link>
          </div>
        </Reveal>
      </div>

      <Reveal delay={900} className="absolute inset-x-4 top-[80%] flex justify-between text-xs font-medium text-ink sm:hidden">
        <span className="rounded-full bg-card/90 px-3 py-1 shadow-sm">You: the idea</span>
        <span className="rounded-full bg-card/90 px-3 py-1 shadow-sm">Atelier: the craft</span>
      </Reveal>

      <p className="mt-auto px-5 pb-5 text-right text-xs text-ink/70 sm:text-sm">
        Michelangelo, <span className="italic">The Creation of Adam</span>, Sistine Chapel, about 1512
      </p>
    </section>
  );
}

function HandLabel({ children, className, side }: { children: React.ReactNode; className: string; side: "left" | "right" }) {
  const line = <span className="h-px w-8 bg-gilt sm:w-12" aria-hidden="true" />;
  const pill = <span className="whitespace-nowrap rounded-full bg-card/90 px-3 py-1 shadow-sm backdrop-blur-sm">{children}</span>;
  return (
    <Reveal delay={900} className={`absolute hidden items-center gap-2 text-sm font-medium text-ink sm:flex ${className}`}>
      {side === "left" ? <>{pill}{line}</> : <>{line}{pill}</>}
    </Reveal>
  );
}

/** The studio itself, hung in a gilded frame: the raw take beside the edit. */
export function StudioShowcase() {
  return (
    <section id="studio" className="mx-auto max-w-6xl px-5 pb-16 pt-10 sm:pb-20 sm:pt-12">
      <Meander className="mb-10" />
      <div className="text-center">
        <Reveal as="h2" className="font-display text-[clamp(2.2rem,4.6vw,3.8rem)] leading-[1.02]">The studio</Reveal>
        <Reveal as="p" delay={100} className="mx-auto mt-4 max-w-[46ch] text-lg text-muted-foreground">
          Bring your footage and a few reels whose style you love, and say how the cut should feel. Your raw take sits on the left, the edit on the right, with every version around them.
        </Reveal>
      </div>
      <Reveal variant="rise" delay={150} className="mt-8 rounded-[26px] border border-gilt/50 p-2 shadow-[0_40px_90px_-50px_rgb(29_25_21/0.6)] sm:p-3">
        <div className="rounded-[20px] border border-gilt/30">
          <StudioWindow />
        </div>
      </Reveal>
      <Reveal as="p" variant="fade" delay={300} className="mt-4 text-center text-[0.95rem] text-muted-foreground">
        Direct edits from the studio, from Claude, or from any MCP client.
      </Reveal>
    </section>
  );
}
