import { cn } from "@/lib/utils";

/*
  Atelier mark: an arched doorway built from three flat pieces (the workshop) with one dot standing in the opening
  (the creator, and a playhead). Colours are the site's aurora green, aurora blue, aurora violet and lamp amber.
  In one colour the doorway reads as a stylised "A". Keep app/icon.svg in step with these paths.
*/
const colors = { crown: "#52e3b0", left: "#6fa8ff", right: "#8a6cf5", creator: "#ffc062" };

export function LogoMark({ height = 24, mono, className }: { height?: number; mono?: string; className?: string }) {
  const fill = (color: string) => mono ?? color;
  return (
    <svg width={height * 0.75} height={height} viewBox="0 0 24 32" aria-hidden="true" className={cn("shrink-0", className)}>
      <path d="M0 12A12 12 0 0 1 24 12Z" fill={fill(colors.crown)} />
      <path d="M0 12H8V32H4A4 4 0 0 1 0 28Z" fill={fill(colors.left)} />
      <path d="M16 12H24V28A4 4 0 0 1 20 32H16Z" fill={fill(colors.right)} />
      <circle cx="12" cy="21" r="3.6" fill={fill(colors.creator)} />
    </svg>
  );
}

/** Mark and wordmark. The wordmark inherits the text colour. */
export function Logo({ height = 24, className }: { height?: number; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5 font-wide font-[780] leading-none tracking-[-0.01em]", className)}>
      <LogoMark height={height} />
      Atelier
    </span>
  );
}
