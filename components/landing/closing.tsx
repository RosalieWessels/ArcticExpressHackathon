import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { Column, Laurel, Meander } from "@/components/brand/ornaments";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Showpiece } from "./showpiece";

const footerLinks = [
  {
    heading: "Product",
    links: [
      { href: "#studio", label: "The studio" },
      { href: "#how", label: "How it works" },
      { href: "#pricing", label: "Pricing" },
    ],
  },
  {
    heading: "App",
    links: [
      { href: "/dashboard", label: "Studio" },
      { href: "/ideas", label: "Ideas" },
      { href: "/library", label: "Style library" },
    ],
  },
];

/** Raphael's School of Athens: a hall of great minds, and a plaque between two columns for the last call to action. */
export function Closing() {
  return (
    <section className="relative overflow-hidden pt-8">
      <figure className="relative">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/art/school-of-athens.webp"
          alt="Raphael's School of Athens: philosophers gathered under tall arches and columns."
          loading="lazy"
          className="h-[clamp(20rem,46vw,40rem)] w-full object-cover object-[50%_40%] [mask-image:linear-gradient(to_bottom,transparent,black_18%,black_60%,transparent)]"
        />
        <figcaption className="museum-plaque absolute right-5 top-[22%] hidden px-3 py-2 text-xs leading-snug text-ink sm:block">
          <span className="block font-medium">Raphael</span>
          <span className="block"><span className="italic">The School of Athens</span>, 1509 to 1511</span>
          <span className="block text-muted-foreground">Apostolic Palace, Vatican</span>
        </figcaption>
      </figure>

      <div className="relative mx-auto -mt-40 max-w-6xl px-5 sm:-mt-56">
        <div className="relative mx-auto max-w-3xl">
          <Column className="absolute -left-24 bottom-0 hidden h-80 w-16 opacity-70 md:block" />
          <Column className="absolute -right-24 bottom-0 hidden h-80 w-16 opacity-70 md:block" />
          <Showpiece className="gilt-edge rounded-2xl px-6 py-12 text-center sm:px-14 sm:py-14">
            <div className="flex items-center justify-center gap-2" aria-hidden="true">
              <Laurel className="h-5 w-12 -scale-x-100" />
              <Laurel className="h-5 w-12" />
            </div>
            <h2 className="landing-h2 mx-auto mt-5 max-w-[18ch]">Start with the footage you already have.</h2>
            <p className="landing-lede mx-auto mt-5 max-w-[44ch]">
              Your story and your style stay yours. The workshop does the cutting, rendering and re-rendering.
            </p>
            <div className="mt-9 flex flex-wrap justify-center gap-3">
              <Link href="/dashboard" className={cn(buttonVariants(), "landing-cta")}>Start a project</Link>
              <Link href="/library" className={cn(buttonVariants({ variant: "outline" }), "landing-cta")}>Add a style</Link>
            </div>
          </Showpiece>
        </div>
      </div>

      <footer className="mt-20 sm:mt-28">
        <Meander className="opacity-60" />
        <div className="mx-auto max-w-6xl px-5 pb-10 pt-12">
          <div className="grid grid-cols-2 gap-x-6 gap-y-10 text-center sm:grid-cols-[minmax(0,1.6fr)_repeat(2,minmax(0,1fr))] sm:text-left">
            <div className="col-span-2 flex flex-col items-center sm:col-span-1 sm:items-start">
              <Logo height={22} className="text-xl text-foreground" />
              <p className="mt-4 max-w-[34ch] text-sm leading-relaxed text-muted-foreground">
                An editing studio for creators. Your story and your style; the workshop does the production.
              </p>
            </div>
            {footerLinks.map((group) => (
              <nav key={group.heading} aria-label={group.heading === "App" ? "Footer" : `Footer ${group.heading.toLowerCase()}`}>
                <p className="text-[0.8125rem] font-medium text-foreground">{group.heading}</p>
                <ul className="mt-3 flex flex-col gap-1">
                  {group.links.map((link) => (
                    <li key={link.href}>
                      <Link href={link.href} className="inline-flex min-h-8 items-center text-sm text-muted-foreground transition-colors hover:text-foreground">
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>
          <div className="mt-12 flex flex-col items-center gap-3 border-t border-border pt-6 text-center text-[0.8125rem] text-muted-foreground sm:flex-row sm:justify-between sm:text-left">
            <span>Built at Arctic Express, Helsinki to Lapland</span>
            <span>Paintings: Michelangelo, Raphael, Vermeer and Leonardo da Vinci, public domain via Wikimedia Commons.</span>
          </div>
        </div>
      </footer>
    </section>
  );
}
