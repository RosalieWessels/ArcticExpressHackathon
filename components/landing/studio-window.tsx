import { ChevronLeft } from "lucide-react";
import { ComparePlayer } from "./reel-player";

/**
 * Mock of the project editor used as the hero image: the raw take beside the edited version,
 * with the brief on the left and the versions on the right. Flat lists, no nested cards.
 */
export function StudioWindow() {
  return (
    <div className="overflow-hidden rounded-[18px] border border-white/10 bg-[#0c1530] text-white shadow-[0_50px_120px_-40px_rgb(6_14_36/0.9)]">
      {/* Top bar */}
      <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3 text-sm">
        <span className="flex items-center gap-1 text-white/55"><ChevronLeft size={16} aria-hidden="true" />Projects</span>
        <span className="font-semibold">Student email perks</span>
        <span className="hidden text-white/45 sm:inline">Tech explainer style</span>
        <span className="ml-auto flex items-center gap-2 text-xs text-white/70">
          <span className="size-2 rounded-full bg-lamp shadow-[0_0_8px_var(--lamp)]" />
          Version 2 rendering
        </span>
      </div>

      <div className="grid md:grid-cols-[15rem_minmax(0,1fr)_15rem]">
        {/* Brief and inputs */}
        <aside className="hidden flex-col border-r border-white/10 p-5 text-sm md:flex">
          <p className="text-white/50">Brief</p>
          <p className="mt-2 leading-relaxed text-white/90">
            Hook in the first second. Pop each tool&rsquo;s logo in as I name it, and put the sites behind me while I explain.
          </p>
          <dl className="mt-auto divide-y divide-white/10 border-y border-white/10">
            <Detail term="Footage" value="Raw.MP4, 0:42" />
            <Detail term="Style" value="last_reel.mp4" />
            <Detail term="Script" value="Attached" />
            <Detail term="Research" value="3 sources, Keenable" />
          </dl>
        </aside>

        {/* Raw beside edited */}
        <div className="relative h-[24rem] overflow-hidden px-4 py-5 sm:h-[34rem] sm:px-6">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/media/edited-3-5.jpg" alt="" aria-hidden="true" className="absolute inset-0 size-full scale-110 object-cover opacity-25 blur-3xl" />
          <ComparePlayer />
        </div>

        {/* Versions */}
        <aside className="flex flex-col border-t border-white/10 p-5 text-sm md:border-l md:border-t-0">
          <p className="text-white/50">Versions</p>
          <ol className="mt-2">
            <li className="border-b border-white/10 py-3">
              <p className="flex items-baseline justify-between">
                <span className="font-medium">Version 2</span>
                <span className="text-xs tabular-nums text-lamp">78%</span>
              </p>
              <p className="mt-1 leading-snug text-white/55">Bigger hook captions, hold the logos a beat longer.</p>
              <span className="mt-3 block h-0.5 rounded-full bg-white/10"><span className="block h-full w-[78%] rounded-full bg-lamp" /></span>
            </li>
            <li className="relative border-b border-white/10 py-3 pl-3">
              <span className="absolute inset-y-3 left-0 w-0.5 rounded-full bg-white" aria-hidden="true" />
              <p className="flex items-baseline justify-between">
                <span className="font-medium">Version 1</span>
                <span className="text-xs tabular-nums text-white/55">0:37</span>
              </p>
              <p className="mt-1 text-white/55">Playing now</p>
            </li>
          </ol>
          <div className="mt-5 flex items-center gap-2 rounded-full border border-white/15 py-1 pl-4 pr-1 md:mt-auto">
            <span className="flex-1 truncate text-[13px] text-white/40">Ask for a change</span>
            <span className="rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-ink">Revise</span>
          </div>
        </aside>
      </div>
    </div>
  );
}

function Detail({ term, value }: { term: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 py-2.5">
      <dt className="text-white/50">{term}</dt>
      <dd className="truncate text-right text-white/85">{value}</dd>
    </div>
  );
}
