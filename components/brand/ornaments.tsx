import { useId } from "react";
import { cn } from "@/lib/utils";

/*
  Classical ornaments drawn as thin gold-leaf lines. Decorative only (aria-hidden); use sparingly:
  a Greek key band to divide, columns to frame one section, a laurel sprig as a small accent.
  They take `currentColor`, so set the colour with a text class (default: text-gilt).
*/

/** A Greek key (meander) band that tiles across its width. */
export function Meander({ className }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg aria-hidden="true" className={cn("block h-4 w-full text-gilt", className)} preserveAspectRatio="none">
      <defs>
        <pattern id={`meander-${id}`} width="24" height="16" patternUnits="userSpaceOnUse">
          <path d="M0 14H24 M0 2H24 M2 14V5H14V11H8V8H11" fill="none" stroke="currentColor" strokeWidth="1.1" />
        </pattern>
      </defs>
      <rect width="100%" height="16" fill={`url(#meander-${id})`} />
    </svg>
  );
}

/** An Ionic column: volutes, a fluted shaft and a stepped base. */
export function Column({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 64 320" className={cn("text-gilt", className)} fill="none" stroke="currentColor" strokeWidth="1.2">
      {/* Abacus and echinus */}
      <path d="M2 4H62V10H2Z" />
      <path d="M8 10C8 20 56 20 56 10" />
      {/* Volutes */}
      <circle cx="10" cy="18" r="7" />
      <circle cx="10" cy="18" r="3" />
      <circle cx="54" cy="18" r="7" />
      <circle cx="54" cy="18" r="3" />
      {/* Necking and shaft with flutes */}
      <path d="M14 26H50" />
      <path d="M15 26V292 M49 26V292" />
      <path d="M22 30V288 M28 30V288 M32 30V288 M36 30V288 M42 30V288" strokeWidth="0.7" opacity="0.7" />
      {/* Base */}
      <path d="M11 292H53V299H11Z" />
      <path d="M6 299H58V306H6Z" />
      <path d="M2 306H62V314H2Z" />
    </svg>
  );
}

/** A laurel sprig: a curved stem with paired leaves. Mirror it with `-scale-x-100`. */
export function Laurel({ className }: { className?: string }) {
  const leaves = [12, 26, 40, 54, 68, 82, 96];
  return (
    <svg aria-hidden="true" viewBox="0 0 120 44" className={cn("text-gilt", className)} fill="none" stroke="currentColor" strokeWidth="1.1">
      <path d="M4 34C40 30 80 22 116 8" />
      {leaves.map((x, index) => {
        const y = 34 - index * 3.9;
        return (
          <g key={x}>
            <ellipse cx={x + 3} cy={y - 7} rx="7" ry="2.6" transform={`rotate(-38 ${x + 3} ${y - 7})`} />
            <ellipse cx={x + 6} cy={y + 4} rx="7" ry="2.6" transform={`rotate(22 ${x + 6} ${y + 4})`} />
          </g>
        );
      })}
    </svg>
  );
}
