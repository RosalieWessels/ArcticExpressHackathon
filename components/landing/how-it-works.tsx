import { Check, FileText, Link2 } from "lucide-react";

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
    <section id="how" className="relative isolate mx-auto max-w-6xl px-5 py-16 sm:py-24">
      {/* A faint sheet of Leonardo's studies behind the section, like sketches pinned to the workshop wall. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/art/leonardo-studies.webp" alt="" aria-hidden="true" loading="lazy"
        className="pointer-events-none absolute -right-10 top-0 -z-10 w-[min(48rem,70%)] opacity-[0.16] mix-blend-multiply [mask-image:radial-gradient(closest-side,black,transparent)]" />
      <div className="max-w-2xl">
        <h2 className="landing-h2 max-w-[18ch]">Three stops from footage to final cut</h2>
        <p className="landing-lede mt-5">Upload, direct, review. The studio does the cutting and rendering in between.</p>
      </div>

      <ol className="relative mt-10 grid gap-5 md:mt-12 md:grid-cols-3">
        {/* A gold track joins the three stops on wide screens. */}
        <span className="absolute left-8 right-8 top-[2.375rem] -z-10 hidden h-px bg-gilt/50 md:block" aria-hidden="true" />
        {stops.map((stop, index) => (
          <li key={stop.title} className="gallery-wall flex flex-col items-center rounded-xl p-5 text-center sm:p-6 md:items-start md:text-left">
            <span className="grid size-9 place-items-center rounded-full border border-gilt/70 bg-card font-display text-[0.95rem] text-ochre" aria-hidden="true">
              {["I", "II", "III"][index]}
            </span>
            <h3 className="mt-5 text-[1.125rem] font-semibold tracking-tight">{stop.title}</h3>
            <p className="mt-1.5 max-w-[36ch] text-[0.9375rem] leading-relaxed text-muted-foreground">{stop.body}</p>
            <div className="mt-6 flex-1 self-stretch rounded-lg border border-border bg-background/70 p-3 text-left" aria-hidden="true">{stop.demo}</div>
          </li>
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
        <li key={file.name} className="flex items-center gap-3 rounded-md border border-border bg-card p-2 pr-3 shadow-xs">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={file.thumb} alt="" className="h-12 w-[27px] shrink-0 rounded-sm object-cover" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate font-medium">{file.name}</span>
              {file.done ? <Check size={15} className="shrink-0 text-aurora" /> : <span className="shrink-0 text-xs tabular-nums text-ochre">64%</span>}
            </div>
            <p className="text-xs text-muted-foreground">{file.kind}</p>
            {!file.done && <span className="mt-1.5 block h-1 rounded-full bg-border"><span className="block h-full w-[64%] rounded-full bg-lamp" /></span>}
          </div>
        </li>
      ))}
    </ul>
  );
}

function DirectDemo() {
  return (
    <div className="flex h-full flex-col gap-3 text-sm">
      <p className="rounded-md border border-border bg-card p-3 leading-relaxed shadow-xs">
        Hook in the first second. Pop each tool&rsquo;s logo in as I name it, and put the sites behind me while I explain.
      </p>
      <div className="flex flex-wrap gap-1.5">
        <span className="flex items-center gap-1.5 rounded-sm bg-muted px-2 py-1 text-xs text-muted-foreground"><FileText size={13} />Script attached</span>
        <span className="flex items-center gap-1.5 rounded-sm bg-muted px-2 py-1 text-xs text-muted-foreground"><Link2 size={13} />3 sources</span>
      </div>
      <span className="mt-auto self-end rounded-md bg-ink px-3 py-1.5 text-xs font-medium text-white">Start edit</span>
    </div>
  );
}

function ReviewDemo() {
  return (
    <div className="flex flex-col gap-2 text-sm">
      <div className="flex items-center gap-3 rounded-md border border-border bg-card p-2 pr-3 shadow-xs">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/media/edited-1-2.jpg" alt="" className="h-12 w-[27px] shrink-0 rounded-sm object-cover" />
        <div className="min-w-0 flex-1">
          <p className="flex justify-between font-medium"><span>Version 1</span><span className="tabular-nums text-muted-foreground">0:37</span></p>
          <p className="text-xs text-aurora">Ready to watch</p>
        </div>
      </div>
      <p className="ml-6 rounded-lg rounded-br-sm bg-ink px-3 py-2 text-xs text-white">Bigger hook captions, please.</p>
      <div className="rounded-md border border-lamp/60 bg-lamp/10 p-3">
        <p className="flex justify-between font-medium"><span>Version 2</span><span className="tabular-nums text-ochre">78%</span></p>
        <p className="text-xs text-muted-foreground">Rendering the video</p>
      </div>
    </div>
  );
}
