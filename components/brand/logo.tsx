import { cn } from "@/lib/utils";

/*
  Atelier mark: an arched doorway (the workshop) with one dot standing in the opening (the creator).
  Drawn in ink with the creator in gold leaf; on dark backgrounds pass `mono` for the arch.
  Keep app/icon.svg in step with these paths.
*/
const ink = "#1d1915";
const gold = "#b08a45";

export function LogoMark({ height = 24, mono, className }: { height?: number; mono?: string; className?: string }) {
  const arch = mono ?? ink;
  return (
    <svg width={height * 0.75} height={height} viewBox="0 0 24 32" aria-hidden="true" className={cn("shrink-0", className)}>
      <path d="M0 12A12 12 0 0 1 24 12Z" fill={arch} />
      <path d="M0 12H8V32H4A4 4 0 0 1 0 28Z" fill={arch} />
      <path d="M16 12H24V28A4 4 0 0 1 20 32H16Z" fill={arch} />
      <circle cx="12" cy="21" r="3.6" fill={gold} />
    </svg>
  );
}

/** Mark and wordmark, set in the display serif. The wordmark inherits the text colour. */
export function Logo({ height = 24, mono, className }: { height?: number; mono?: string; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5 font-display leading-none tracking-[0.01em]", className)}>
      <LogoMark height={height} mono={mono} />
      Atelier
    </span>
  );
}
