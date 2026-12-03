"use client";

import { useRef } from "react";
import { Pause, Play } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { useFollower, useVisiblePlayback } from "./reel-player";
import { Showpiece } from "./showpiece";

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
    <section id="example" className="mx-auto max-w-6xl px-5 py-16 sm:py-24">
      <div className="grid items-center gap-12 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:gap-16">
        <div>
          <h2 className="landing-h2 max-w-[16ch]">Another creator, another style</h2>
          <p className="landing-lede mt-5 max-w-[46ch]">
            The same take can be cut many ways. This creator explains a software engineering roadmap, and her edit leans on B-roll and on-screen cards rather than logos and big captions.
          </p>
          <ul className="mt-8 flex flex-col">
            {changes.map((change) => (
              <li key={change.title} className="border-t border-border py-4 last:border-b">
                <p className="font-medium text-foreground">{change.title}</p>
                <p className="mt-0.5 text-[0.9375rem] text-muted-foreground">{change.detail}</p>
              </li>
            ))}
          </ul>
        </div>

        {/* On small screens the videos come first: the proof before the explanation. */}
        <Showpiece className="gallery-wall order-first flex flex-col items-center gap-6 rounded-2xl bg-card px-4 py-7 sm:px-8 sm:py-9 md:order-none">
          <div className="flex items-end justify-center gap-4 sm:gap-6">
            <div className="flex flex-col items-center gap-3">
              <p className="text-[0.8125rem] font-medium text-muted-foreground">Raw take</p>
              <Phone>
                <video ref={raw} className="size-full object-cover" src="/media/swe-raw.mp4" poster="/media/swe-raw-2.jpg" muted loop playsInline preload="metadata"
                  aria-label="The raw take: a creator talking to camera at her desk, no captions or graphics." />
              </Phone>
            </div>
            <div className="flex flex-col items-center gap-3">
              <p className="text-[0.8125rem] font-medium text-foreground">Edited reel</p>
              <Phone highlight>
                <video ref={edited} className="size-full object-cover" src="/media/swe-edited.mp4" poster="/media/swe-edited-1-5.jpg" muted loop playsInline preload="metadata"
                  aria-label="The edited reel: keyword captions, on-screen cards and cutaways to a laptop and a first day at Apple." />
              </Phone>
            </div>
          </div>
          <button type="button" onClick={toggle} className={buttonVariants({ variant: "outline" })}>
            {playing ? <Pause size={14} fill="currentColor" aria-hidden="true" /> : <Play size={14} fill="currentColor" aria-hidden="true" />}
            {playing ? "Pause both" : "Play both"}
          </button>
        </Showpiece>
      </div>
    </section>
  );
}

function Phone({ children, highlight = false }: { children: React.ReactNode; highlight?: boolean }) {
  return (
    <div
      className={
        "aspect-[9/16] w-[min(36vw,15rem)] overflow-hidden rounded-[20px] bg-night " +
        (highlight ? "shadow-[0_24px_50px_-22px_rgb(23_20_15/0.55)] ring-1 ring-gilt/70" : "shadow-[0_14px_30px_-20px_rgb(23_20_15/0.45)] ring-1 ring-ink/10")
      }
    >
      {children}
    </div>
  );
}
