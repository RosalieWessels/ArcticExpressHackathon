import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The header every workspace page shares: an inscriptional title, one muted line, and actions (or a
 * museum plaque) on the right. A hairline closes it off from the page body.
 */
export function PageHeader({ title, description, actions, className }: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("mb-8 flex flex-wrap items-end justify-between gap-x-8 gap-y-5 border-b border-border pb-6", className)}>
      <div className="min-w-0 max-w-[60ch]">
        <h1 className="font-display text-[2.25rem] leading-[1.08] text-foreground sm:text-[2.5rem]">{title}</h1>
        {description && <p className="mt-2 text-[0.9375rem] leading-relaxed text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/** A small painting in a white mat with a gilt hairline, captioned like a museum label. */
export function Plaque({ src, alt, caption, position, className }: {
  src: string;
  alt: string;
  caption: string;
  /** CSS object-position for the crop. */
  position?: string;
  className?: string;
}) {
  return (
    <figure className={cn("hidden shrink-0 md:block", className)}>
      <div className="rounded-md border border-border bg-card p-1 shadow-card">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt} loading="lazy" style={{ objectPosition: position }}
          className="h-[7.5rem] w-24 rounded-[4px] object-cover outline outline-1 -outline-offset-1 outline-gilt/40" />
      </div>
      <figcaption className="mt-2 text-center text-[0.75rem] leading-none text-muted-foreground">{caption}</figcaption>
    </figure>
  );
}

/** A section heading inside a panel: 17px title, a muted helper line, actions on the right. */
export function SectionHeader({ id, title, description, actions, className }: {
  id?: string;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-start justify-between gap-4", className)}>
      <div className="min-w-0">
        <h2 id={id} className="text-[1.0625rem] font-semibold leading-snug tracking-tight text-foreground">{title}</h2>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2 pt-0.5">{actions}</div>}
    </div>
  );
}
