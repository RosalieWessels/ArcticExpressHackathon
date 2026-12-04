import Link from "next/link";
import { Check } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { startingCredits } from "@/lib/config";
import { creditPacks, describePack, editCredits } from "@/lib/creem/catalog";
import { cn } from "@/lib/utils";

const included = [
  `${startingCredits} credits to start`,
  `${editCredits} credits per edit or revision`,
  "Credits come back if an edit fails",
  "Spending limits for agents",
];

/** Prices are in minor units; show whole amounts without decimals and per-edit prices with cents. */
function money(minor: number, currency: string) {
  return new Intl.NumberFormat("en", { style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(minor / 100);
}

export function Pricing() {
  // The packs come from the server-owned catalog Creem checkout uses, so the page can't drift from what's sold.
  const packs = creditPacks.map(describePack);

  return (
    <section id="pricing" className="mx-auto max-w-6xl px-5 py-16 sm:py-24">
      <div className="max-w-2xl">
        <h2 className="landing-h2">Pay per edit</h2>
        <p className="landing-lede mt-5 max-w-[52ch]">
          No subscription. Every edit and every revision costs {editCredits} credits. When you need more, buy a pack: 20 credits for €5, up to 150 for €25.
        </p>
      </div>

      <div className="mt-10 grid grid-cols-3 gap-3 md:mt-12 md:grid-cols-2 md:gap-4 lg:grid-cols-[minmax(0,1.25fr)_repeat(3,minmax(0,1fr))]">
        {/* The way in: welcome credits, highlighted with a gold-leaf hairline. */}
        <article className="gilt-edge col-span-3 flex flex-col rounded-xl p-6 sm:p-7 md:col-span-1">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-[1.0625rem] font-semibold tracking-tight">Start free</h3>
            <span className="rounded-sm bg-lamp/15 px-1.5 py-0.5 text-xs font-medium text-ochre">Welcome credits</span>
          </div>
          <p className="mt-5 flex items-baseline gap-2">
            <span className="text-[2.75rem] font-semibold leading-none tracking-[-0.035em] tabular-nums">{startingCredits}</span>
            <span className="text-sm text-muted-foreground">credits</span>
          </p>
          <p className="mt-2 text-sm text-muted-foreground">Enough for {Math.floor(startingCredits / editCredits)} edits or revisions.</p>
          <ul className="mt-6 flex flex-col gap-2.5 border-t border-border pt-6 text-[0.9375rem]">
            {included.map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <Check size={16} className="mt-[3px] shrink-0 text-aurora" aria-hidden="true" />
                {item}
              </li>
            ))}
          </ul>
          <div className="mt-auto pt-7">
            <Link href="/dashboard" className={cn(buttonVariants(), "w-full")}>Start a project</Link>
          </div>
        </article>

        {packs.map((pack) => (
          // Phones: three compact packs side by side (name, price, credits); the full card from tablets up.
          <article key={pack.id} className="gallery-wall flex flex-col items-center rounded-xl px-2 py-4 text-center md:items-stretch md:p-6 md:text-left">
            <h3 className="text-[0.8125rem] font-semibold tracking-tight md:text-[1.0625rem]">{pack.name.replace(/ pack$/i, "")}<span className="hidden md:inline"> pack</span></h3>
            <p className="mt-2 text-[1.75rem] font-semibold leading-none tracking-[-0.035em] tabular-nums md:mt-5 md:text-[2.75rem]">{money(pack.price, pack.currency)}</p>
            <p className="mt-1.5 text-xs text-muted-foreground md:hidden">{pack.credits} credits</p>
            <p className="mt-2 hidden text-sm text-muted-foreground md:block">One-time pack</p>
            <dl className="mt-6 hidden flex-col gap-2.5 border-t border-border pt-6 text-[0.9375rem] md:flex">
              <PackRow term="Credits" value={String(pack.credits)} />
              <PackRow term="Edits or revisions" value={String(pack.edits)} />
              <PackRow term="Per edit" value={money(pack.pricePerEdit, pack.currency)} />
            </dl>
            <p className="mt-6 hidden text-sm leading-relaxed text-muted-foreground md:block">{pack.description}</p>
          </article>
        ))}
      </div>
      <p className="mt-6 text-balance text-center text-sm text-muted-foreground md:text-left">Buy packs from your account page whenever your balance runs low. Checkout by Creem.</p>
    </section>
  );
}

function PackRow({ term, value }: { term: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-muted-foreground">{term}</dt>
      <dd className="font-medium tabular-nums">{value}</dd>
    </div>
  );
}
