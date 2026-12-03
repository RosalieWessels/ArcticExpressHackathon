import { ChevronLeft } from "lucide-react";
import { ComparePlayer } from "./reel-player";

/**
 * Mock of the project editor used as the hero image: the raw take beside the edited version,
 * with the brief on the left and the versions on the right. Flat lists, no nested cards.
 */
export function StudioWindow() {
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card text-ink">
      {/* Top bar */}
      <div className="flex items-center gap-3 border-b border-border bg-[#fcfbf9] px-4 py-2.5 text-sm">
        <span className="flex items-center gap-1 text-muted-foreground"><ChevronLeft size={16} aria-hidden="true" />Projects</span>
        <span className="text-border" aria-hidden="true">/</span>
        <span className="font-medium">Student email perks</span>
        <span className="hidden rounded-sm bg-muted px-1.5 py-0.5 text-xs text-muted-foreground sm:inline">Tech explainer style</span>
        <span className="ml-auto flex items-center gap-1.5 rounded-sm bg-lamp/15 px-2 py-0.5 text-xs font-medium text-ochre">
          <span className="size-1.5 rounded-full bg-lamp" />
          Version 2 rendering
        </span>
      </div>

      <div className="grid md:grid-cols-[15rem_minmax(0,1fr)_15rem]">
        {/* Brief and inputs */}
        <aside className="hidden flex-col border-r border-border p-5 text-sm md:flex">
          <p className="text-[0.8125rem] font-medium text-muted-foreground">Brief</p>
          <p className="mt-2 leading-relaxed text-ink/90">
            Hook in the first second. Pop each tool&rsquo;s logo in as I name it, and put the sites behind me while I explain.
          </p>
          <dl className="mt-auto divide-y divide-border border-y border-border text-[0.8125rem]">
            <Detail term="Footage" value="Raw.MP4, 0:42" />
            <Detail term="Style" value="last_reel.mp4" />
            <Detail term="Script" value="Attached" />
            <Detail term="Research" value="3 sources, Keenable" />
          </dl>
        </aside>

        {/* Raw beside edited */}
        <div className="relative h-[24rem] overflow-hidden bg-muted px-4 py-5 sm:h-[34rem] sm:px-6">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/media/edited-3-5.jpg" alt="" aria-hidden="true" className="absolute inset-0 size-full scale-110 object-cover opacity-20 blur-3xl" />
          <ComparePlayer tone="light" />
        </div>

        {/* Versions */}
        <aside className="flex flex-col border-t border-border p-5 text-sm md:border-l md:border-t-0">
          <p className="text-[0.8125rem] font-medium text-muted-foreground">Versions</p>
          <ol className="mt-2">
            <li className="border-b border-border py-3">
              <p className="flex items-baseline justify-between">
                <span className="font-medium">Version 2</span>
                <span className="text-xs tabular-nums text-ochre">78%</span>
              </p>
              <p className="mt-1 leading-snug text-muted-foreground">Bigger hook captions, hold the logos a beat longer.</p>
              <span className="mt-3 block h-1 rounded-full bg-ink/10"><span className="block h-full w-[78%] rounded-full bg-lamp" /></span>
            </li>
            <li className="relative border-b border-border py-3 pl-3">
              <span className="absolute inset-y-3 left-0 w-0.5 rounded-full bg-ink" aria-hidden="true" />
              <p className="flex items-baseline justify-between">
                <span className="font-medium">Version 1</span>
                <span className="text-xs tabular-nums text-muted-foreground">0:37</span>
              </p>
              <p className="mt-1 text-muted-foreground">Playing now</p>
            </li>
          </ol>
          <div className="mt-5 flex items-center gap-2 rounded-md border border-input bg-card py-1 pl-3 pr-1 shadow-xs md:mt-auto">
            <span className="flex-1 truncate text-[0.8125rem] text-ink/40">Ask for a change</span>
            <span className="rounded-[6px] bg-ink px-2.5 py-1.5 text-xs font-medium text-card">Revise</span>
          </div>
        </aside>
      </div>
    </div>
  );
}

function Detail({ term, value }: { term: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 py-2.5">
      <dt className="text-muted-foreground">{term}</dt>
      <dd className="truncate text-right text-ink/85">{value}</dd>
    </div>
  );
}
