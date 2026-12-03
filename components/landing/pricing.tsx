import Link from "next/link";
import { Check } from "lucide-react";
import { Reveal } from "@/components/reveal";
import { buttonVariants } from "@/components/ui/button";
import { startingCredits } from "@/lib/config";

const included = [
  `${startingCredits} credits to start`,
  "5 credits per edit or revision",
  "Credits come back if an edit fails",
  "Spending limits for agents",
];

export function Pricing() {
  return (
    <section id="pricing" className="mx-auto max-w-6xl px-5 py-24 sm:py-32">
      <div className="grid gap-12 md:grid-cols-2 md:items-end">
        <div>
          <Reveal as="h2" className="font-wide text-[clamp(2rem,4.4vw,3.5rem)] font-[760] leading-[1.02] tracking-[-0.02em]">Pay per edit</Reveal>
          <Reveal as="p" delay={100} className="mt-5 max-w-[40ch] text-lg leading-relaxed text-muted-foreground">
            No subscription. Every edit and every revision costs 5 credits. When you need more, buy a pack: 20 credits for €5, up to 150 for €25.
          </Reveal>
        </div>
        <Reveal variant="rise" delay={150} className="rounded-[22px] border border-border bg-card p-7">
          <ul className="flex flex-col gap-3.5">
            {included.map((item, index) => (
              <Reveal as="li" key={item} delay={350 + index * 80} className="flex items-center gap-3">
                <Check size={18} className="shrink-0 text-cobalt" aria-hidden="true" />
                {item}
              </Reveal>
            ))}
          </ul>
          <div className="mt-7 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-6">
            <Link href="/dashboard" className={buttonVariants()}>Start a project</Link>
            <span className="text-sm text-muted-foreground">Checkout by Creem</span>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
