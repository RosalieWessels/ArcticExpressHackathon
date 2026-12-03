"use client";

import { useRef } from "react";
import { Reveal } from "@/components/reveal";
import { useFollower, useVisiblePlayback } from "./reel-player";

// A second creator with a different style from the hero example. Her raw take and the edit run the same length,
// so the two clips stay in step frame for frame.
const changes = [
  { title: "Cutaways to real moments", detail: "First day at Apple, a hackathon stage, code on a laptop." },
  { title: "A roadmap that fills in as she talks", detail: "Each step lights up when she reaches it." },
  { title: "Cards for every tool she names", detail: "GitHub, the terminal, Python, TypeScript, Vercel." },
  { title: "Captions with the key word in colour", detail: "Timed to her speech, nothing trimmed." },
];

export function BeforeAfter() {
  const raw = useRef<HTMLVideoElement>(null);
  const edited = useRef<HTMLVideoElement>(null);
  const { playing, toggle } = useVisiblePlayback(edited);
  useFollower(edited, raw);

  return (
    <section id="example" className="mx-auto max-w-6xl px-5 py-24 sm:py-32">
      <div className="grid items-center gap-14 md:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] md:gap-16">
        <div>
          <Reveal as="h2" className="max-w-[16ch] font-wide text-[clamp(2rem,4.4vw,3.5rem)] font-[760] leading-[1.02] tracking-[-0.02em]">
            Another creator, another style
          </Reveal>
          <Reveal as="p" delay={100} className="mt-5 max-w-[42ch] text-lg leading-relaxed text-muted-foreground">
            The same take can be cut many ways. This creator explains a software engineering roadmap, and her edit leans on B-roll and on-screen cards rather than logos and big captions.
          </Reveal>
          <ul className="mt-9 flex flex-col">
            {changes.map((change, index) => (
              <Reveal as="li" key={change.title} delay={200 + index * 90} className="border-t border-border py-3.5 last:border-b">
                <p className="font-semibold">{change.title}</p>
                <p className="text-muted-foreground">{change.detail}</p>
              </Reveal>
            ))}
          </ul>
        </div>

        {/* On small screens the videos come first: the proof before the explanation. */}
        <div className="order-first flex flex-col items-center gap-5 md:order-none">
          <div className="flex items-end justify-center gap-4 sm:gap-6">
            <Reveal variant="rise" delay={150} className="flex flex-col items-center gap-3">
              <p className="text-sm font-medium text-muted-foreground">Raw take</p>
              <Phone>
                <video ref={raw} className="size-full object-cover" src="/media/swe-raw.mp4" poster="/media/swe-raw-2.jpg" muted loop playsInline preload="metadata"
                  aria-label="The raw take: a creator talking to camera at her desk, no captions or graphics." />
              </Phone>
            </Reveal>
            <Reveal variant="rise" delay={300} className="flex flex-col items-center gap-3">
              <p className="text-sm font-medium">Edited reel</p>
              <Phone highlight>
                <video ref={edited} className="size-full object-cover" src="/media/swe-edited.mp4" poster="/media/swe-edited-1-5.jpg" muted loop playsInline preload="metadata"
                  aria-label="The edited reel: keyword captions, on-screen cards and cutaways to a laptop and a first day at Apple." />
              </Phone>
            </Reveal>
          </div>
          <button type="button" onClick={toggle} className="text-sm font-medium text-muted-foreground underline underline-offset-4 hover:text-ink">
            {playing ? "Pause both" : "Play both"}
          </button>
        </div>
      </div>
    </section>
  );
}

function Phone({ children, highlight = false }: { children: React.ReactNode; highlight?: boolean }) {
  return (
    <div
      className={
        "aspect-[9/16] w-[min(40vw,15.5rem)] overflow-hidden rounded-[24px] bg-night " +
        (highlight ? "shadow-[0_30px_70px_-25px_rgb(23_34_63/0.55)] ring-2 ring-ink" : "ring-1 ring-border")
      }
    >
      {children}
    </div>
  );
}
