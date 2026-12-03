"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Search } from "lucide-react";
import { Reveal } from "@/components/reveal";
import { cn } from "@/lib/utils";

type Feature = { title: string; body: string; demo: (active: boolean) => ReactNode };

const features: Feature[] = [
  {
    title: "Your style, remembered",
    body: "Save how you like to edit as a style: pacing, sound, titles. Start any project from it, or let the studio learn it from your reference videos.",
    demo: () => <StyleDemo />,
  },
  {
    title: "Research when the story needs it",
    body: "Look up a topic and attach the sources to your brief, so every fact in the cut has somewhere to come from.",
    demo: () => <ResearchDemo />,
  },
  {
    title: "Watch the edit happen",
    body: "Each step reports back as it runs, from reviewing your footage to rendering the final file.",
    demo: (active) => <ProgressDemo active={active} />,
  },
  {
    title: "Revise in plain words",
    body: "Describe what to change. The studio uses the last version as a reference and keeps every cut, so you can always go back.",
    demo: () => <ReviseDemo />,
  },
  {
    title: "Let your agent drive, within budget",
    body: "Connect Claude or any MCP client. Agents can upload, edit and revise, but only up to the credit limit you give them.",
    demo: () => <AgentDemo />,
  },
];

export function Features() {
  const [active, setActive] = useState(0);
  const items = useRef<(HTMLLIElement | null)[]>([]);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActive(Number((entry.target as HTMLElement).dataset.index));
        }
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    items.current.forEach((item) => item && observer.observe(item));
    return () => observer.disconnect();
  }, []);

  return (
    <section id="features" className="border-y border-border bg-card">
      <div className="mx-auto max-w-6xl px-5 py-24 sm:py-32">
        <Reveal as="h2" className="max-w-[20ch] font-wide text-[clamp(2rem,4.4vw,3.5rem)] font-[760] leading-[1.02] tracking-[-0.02em]">
          What the studio handles for you
        </Reveal>

        <div className="mt-10 grid grid-cols-1 gap-10 md:mt-4 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:gap-16">
          <ol className="min-w-0">
            {features.map((feature, index) => (
              <li
                key={feature.title}
                ref={(element) => { items.current[index] = element; }}
                data-index={index}
                className={cn(
                  "flex flex-col justify-center py-8 transition-opacity duration-300 md:min-h-[62vh] md:py-0",
                  active === index ? "md:opacity-100" : "md:opacity-35",
                )}
              >
                <Reveal>
                  <h3 className="font-semiwide text-[1.65rem] font-bold leading-tight tracking-[-0.01em]">{feature.title}</h3>
                  <p className="mt-3 max-w-[40ch] text-lg leading-relaxed text-muted-foreground">{feature.body}</p>
                </Reveal>
                {/* On small screens each demo sits under its text. */}
                <Reveal variant="rise" delay={120} className="mt-6 md:hidden" aria-hidden="true">
                  <DemoFrame>{feature.demo(true)}</DemoFrame>
                </Reveal>
              </li>
            ))}
          </ol>

          <div className="relative hidden md:block" aria-hidden="true">
            <div className="sticky top-[calc(50vh-13rem)] h-[26rem]">
              <Reveal variant="rise" className="relative h-full">
                {features.map((feature, index) => (
                  <div
                    key={feature.title}
                    className={cn(
                      "absolute inset-0 transition-[opacity,transform,filter] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)]",
                      active === index ? "opacity-100" : "pointer-events-none opacity-0",
                      active !== index && (index < active ? "-translate-y-4 blur-sm" : "translate-y-4 blur-sm"),
                    )}
                  >
                    <DemoFrame>{feature.demo(active === index)}</DemoFrame>
                  </div>
                ))}
              </Reveal>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function DemoFrame({ children }: { children: ReactNode }) {
  return <div className="flex h-full min-h-[22rem] flex-col justify-center rounded-[22px] bg-snow p-5 sm:p-8">{children}</div>;
}

function StyleDemo() {
  return (
    <div className="mx-auto flex w-full max-w-md gap-5 rounded-2xl border border-border bg-card p-5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/media/swe-edited-10-5.jpg" alt="" className="h-40 w-[90px] shrink-0 rounded-xl object-cover" />
      <div className="min-w-0">
        <p className="text-sm text-muted-foreground">Style</p>
        <p className="mt-0.5 font-semiwide text-xl font-bold">Roadmap explainer</p>
        <ul className="mt-3 flex flex-wrap gap-1.5 text-sm">
          {["Keyword captions", "B-roll cutaways", "Progress roadmap", "Tool cards"].map((trait) => (
            <li key={trait} className="rounded-full border border-border px-2.5 py-0.5">{trait}</li>
          ))}
        </ul>
        <p className="mt-4 text-sm text-muted-foreground">Learned from 3 of her reels</p>
      </div>
    </div>
  );
}

function ResearchDemo() {
  // Titles are from a real Keenable search for this topic.
  const sources = ["GitHub Student Developer Pack", "GitHub Student Developer Pack: How to Get It and What's Free in 2026", "Student-Dev-Perks: free tools for school emails"];
  return (
    <div className="mx-auto w-full max-w-md">
      <div className="flex items-center gap-2 rounded-full border border-border bg-card px-4 py-3">
        <Search size={17} className="text-muted-foreground" />
        <span>Free tools with a student email</span>
      </div>
      <ul className="mt-4 flex flex-col gap-2">
        {sources.map((source) => (
          <li key={source} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-sm">
            <span className="font-medium">{source}</span>
            <Check size={16} className="shrink-0 text-cobalt" />
          </li>
        ))}
      </ul>
      <p className="mt-4 text-sm text-muted-foreground">3 sources attached to the brief. Search by Keenable.</p>
    </div>
  );
}

// The same steps the editing worker reports.
const steps = [
  "Preparing the editing workspace",
  "Reviewing footage and creative style",
  "Transcribing the source footage",
  "Assembling the cut",
  "Rendering the video",
  "Uploading the preview",
];

function ProgressDemo({ active }: { active: boolean }) {
  const [current, setCurrent] = useState(steps.length);

  useEffect(() => {
    if (!active || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setCurrent(steps.length);
      return;
    }
    setCurrent(0);
    const timer = setInterval(() => setCurrent((step) => (step >= steps.length ? 0 : step + 1)), 1100);
    return () => clearInterval(timer);
  }, [active]);

  const done = current >= steps.length;
  return (
    <div className="mx-auto w-full max-w-md rounded-2xl border border-border bg-card p-6">
      <p className="flex justify-between font-semibold">
        <span>Version 1</span>
        <span className="tabular-nums text-muted-foreground">{done ? "Ready" : `${Math.round(((current + 1) / (steps.length + 1)) * 100)}%`}</span>
      </p>
      <ol className="mt-5 flex flex-col gap-3">
        {steps.map((step, index) => {
          const state = index < current ? "done" : index === current ? "now" : "next";
          return (
            <li key={step} className={cn("flex items-center gap-3 text-sm transition-colors", state === "next" && "text-muted-foreground/60")}>
              <span
                className={cn(
                  "grid size-5 shrink-0 place-items-center rounded-full border",
                  state === "done" && "border-ink bg-ink text-white",
                  state === "now" && "border-lamp bg-lamp/30",
                  state === "next" && "border-border",
                )}
              >
                {state === "done" && <Check size={12} strokeWidth={3} />}
                {state === "now" && <span className="size-1.5 animate-pulse rounded-full bg-[#b9771a]" />}
              </span>
              {step}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function ReviseDemo() {
  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-3 text-sm">
      <div className="flex items-center gap-4 rounded-2xl border border-border bg-card p-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/media/swe-edited-6.jpg" alt="" className="h-24 w-[54px] shrink-0 rounded-lg object-cover" />
        <div className="flex-1">
          <p className="flex justify-between font-semibold"><span>Version 1</span><span className="tabular-nums text-muted-foreground">0:54</span></p>
          <p className="mt-1 text-muted-foreground">Ready to watch</p>
        </div>
      </div>
      <p className="ml-10 rounded-2xl rounded-br-sm bg-ink px-4 py-3 text-white">Add the hackathon clip when I mention projects, and slow the roadmap down.</p>
      <div className="flex items-center gap-4 rounded-2xl border border-border bg-card p-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/media/swe-edited-28-5.jpg" alt="" className="h-24 w-[54px] shrink-0 rounded-lg object-cover" />
        <div className="flex-1">
          <p className="flex justify-between font-semibold"><span>Version 2</span><span className="tabular-nums text-muted-foreground">0:54</span></p>
          <p className="mt-1 text-muted-foreground">Ready to watch. Version 1 is still here.</p>
        </div>
      </div>
    </div>
  );
}

function AgentDemo() {
  return (
    <div className="mx-auto w-full max-w-md overflow-hidden rounded-2xl bg-night text-[0.82rem] leading-relaxed text-white/85">
      <p className="border-b border-white/10 px-4 py-2.5 text-xs text-white/50">MCP server</p>
      <pre className="overflow-x-auto px-4 py-4 font-mono">
{`url  https://your-studio/api/mcp

`}<span className="text-white/50">{`# tools`}</span>{`
estimate_cost       get_credit_balance
create_project      get_upload_url
edit_video          revise_video
get_job_status      get_video

`}<span className="text-aurora">{`edit_video`}</span>{`({
  projectId: "student-email-perks",
  instructions: "Hook first, logos as I name them",
  maxCredits: 10
})`}</pre>
      <p className="border-t border-white/10 px-4 py-2.5 text-xs text-white/60">Edits stop at the credit limit you set.</p>
    </div>
  );
}
