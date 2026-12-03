import { cn } from "@/lib/utils";

/** Fells on the horizon and the snowfield below them. Full-bleed; position it with `className` (top/bottom). */
export function Horizon({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn("pointer-events-none absolute inset-x-0", className)}>
      <svg
        className="absolute bottom-[calc(100%-1px)] left-0 h-[clamp(64px,9vw,150px)] w-full"
        viewBox="0 0 1440 160"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="fell-far" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#1c387f" />
            <stop offset="1" stopColor="#2c4f9f" />
          </linearGradient>
          <linearGradient id="fell-mid" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#8fa9d8" />
            <stop offset="1" stopColor="#b9cbe8" />
          </linearGradient>
          <linearGradient id="fell-near" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#eef3fb" />
            <stop offset="1" stopColor="#d6e1f2" />
          </linearGradient>
        </defs>
        {/* Distant fells, dark against the horizon glow */}
        <path
          fill="url(#fell-far)"
          d="M0 104 C 90 86 170 70 260 80 C 350 90 420 62 520 58 C 610 55 680 84 760 88 C 860 93 930 60 1040 56 C 1140 52 1220 80 1300 82 C 1370 84 1410 74 1440 70 L1440 160 L0 160 Z"
        />
        {/* Snow-lit middle ridge */}
        <path
          fill="url(#fell-mid)"
          d="M0 128 C 120 112 220 104 330 112 C 440 120 520 100 640 98 C 760 96 840 118 960 116 C 1080 114 1160 100 1270 104 C 1360 107 1410 114 1440 112 L1440 160 L0 160 Z"
        />
        {/* Foreground snowfield edge */}
        <path
          fill="url(#fell-near)"
          d="M0 146 C 180 136 340 140 520 134 C 700 128 860 142 1040 138 C 1220 134 1340 140 1440 136 L1440 160 L0 160 Z"
        />
      </svg>
      <div className="absolute inset-0 bg-gradient-to-b from-[#d6e1f2] via-[#e8eef8] to-snow" />
      {/* Aurora light reflected on the snow */}
      <div className="absolute inset-x-0 top-0 h-48 bg-[radial-gradient(55%_100%_at_45%_0%,rgb(82_227_176/0.16),transparent_70%)]" />
    </div>
  );
}
