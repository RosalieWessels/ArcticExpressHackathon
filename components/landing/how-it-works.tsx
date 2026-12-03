import { Check, FileText, Link2 } from "lucide-react";
import { Reveal } from "@/components/reveal";

const stops = [
  {
    title: "Upload",
    body: "Add your raw footage, plus a few videos whose style you want to borrow.",
    demo: <UploadDemo />,
  },
  {
    title: "Direct",
    body: "Say how the cut should feel. Attach a script or research when the story needs facts.",
    demo: <DirectDemo />,
  },
  {
    title: "Review",
    body: "Watch each version, then ask for changes in plain words. Every version is kept.",
    demo: <ReviewDemo />,
  },
];

export function HowItWorks() {
  return (
    <section id="how" className="mx-auto max-w-6xl px-5 py-24 sm:py-32">
      <Reveal as="h2" className="max-w-[18ch] font-wide text-[clamp(2rem,4.4vw,3.5rem)] font-[760] leading-[1.02] tracking-[-0.02em]">
        Three stops from footage to final cut
      </Reveal>

      <ol className="relative mt-16 grid gap-12 md:grid-cols-3 md:gap-6">
        {/* The track connecting the stops draws itself, then each stop falls in. */}
        <Reveal as="span" variant="draw" className="absolute left-4 right-4 top-4 hidden h-px bg-ink/25 md:block" />
        {stops.map((stop, index) => (
          <Reveal as="li" key={stop.title} delay={250 + index * 160} className="relative flex flex-col">
            <span className="relative grid size-8 place-items-center rounded-full border border-ink bg-snow text-sm font-semibold tabular-nums">
              {index + 1}
            </span>
            <h3 className="mt-6 font-semiwide text-2xl font-bold tracking-[-0.01em]">{stop.title}</h3>
            <p className="mt-2 max-w-[34ch] text-muted-foreground">{stop.body}</p>
            <Reveal variant="rise" delay={400 + index * 160} className="mt-7 flex-1">
              <div className="h-full rounded-2xl border border-border bg-card p-4" aria-hidden="true">{stop.demo}</div>
            </Reveal>
          </Reveal>
        ))}
      </ol>
    </section>
  );
}

function UploadDemo() {
  const files = [
    { name: "Raw.MP4", kind: "Footage, 0:42", thumb: "/media/raw-2.jpg", done: true },
    { name: "last_reel.mp4", kind: "Style reference", thumb: "/media/edited-29.jpg", done: true },
    { name: "screen_recordings.mov", kind: "Footage", thumb: "/media/edited-16.jpg", done: false },
  ];
  return (
    <ul className="flex flex-col gap-2 text-sm">
      {files.map((file) => (
        <li key={file.name} className="flex items-center gap-3 rounded-xl bg-snow p-2 pr-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={file.thumb} alt="" className="h-12 w-[27px] shrink-0 rounded-md object-cover" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate font-medium">{file.name}</span>
              {file.done ? <Check size={15} className="shrink-0 text-cobalt" /> : <span className="shrink-0 text-xs tabular-nums text-muted-foreground">64%</span>}
            </div>
            <p className="text-xs text-muted-foreground">{file.kind}</p>
            {!file.done && <span className="mt-1.5 block h-1 rounded-full bg-border"><span className="block h-full w-[64%] rounded-full bg-ink" /></span>}
          </div>
        </li>
      ))}
    </ul>
  );
}

function DirectDemo() {
  return (
    <div className="flex h-full flex-col gap-3 text-sm">
      <p className="rounded-xl bg-snow p-3 leading-relaxed">
        Hook in the first second. Pop each tool&rsquo;s logo in as I name it, and put the sites behind me while I explain.
      </p>
      <div className="flex flex-wrap gap-2">
        <span className="flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs"><FileText size={13} />Script attached</span>
        <span className="flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs"><Link2 size={13} />3 sources</span>
      </div>
      <span className="mt-auto self-end rounded-full bg-ink px-4 py-1.5 text-xs font-semibold text-white">Start edit</span>
    </div>
  );
}

function ReviewDemo() {
  return (
    <div className="flex flex-col gap-2 text-sm">
      <div className="flex items-center gap-3 rounded-xl bg-snow p-2 pr-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/media/edited-1-2.jpg" alt="" className="h-12 w-[27px] shrink-0 rounded-md object-cover" />
        <div className="min-w-0 flex-1">
          <p className="flex justify-between font-medium"><span>Version 1</span><span className="tabular-nums text-muted-foreground">0:37</span></p>
          <p className="text-xs text-muted-foreground">Ready to watch</p>
        </div>
      </div>
      <p className="ml-6 rounded-xl rounded-br-sm bg-ink px-3 py-2 text-xs text-white">Bigger hook captions, please.</p>
      <div className="rounded-xl border border-lamp bg-lamp/15 p-3">
        <p className="flex justify-between font-medium"><span>Version 2</span><span className="tabular-nums">78%</span></p>
        <p className="text-xs text-muted-foreground">Rendering the video</p>
      </div>
    </div>
  );
}
