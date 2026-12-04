"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { onAuthStateChanged } from "firebase/auth";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AlertCircle, Check, Link2, Loader2 } from "lucide-react";
import { api, json, message } from "@/components/api";
import { IdeasPanel } from "@/components/ideas/ideas";
import { Button, buttonVariants } from "@/components/ui/button";
import { firebaseAuth, firebaseAuthEnabled } from "@/lib/firebase/client";
import { cn } from "@/lib/utils";
import { SectionHeader } from "./page-header";
import { ProjectsGrid } from "./projects-grid";
import type { Project, VideoAsset } from "@/types";

export function Home() {
  const name = useFirstName();
  const [projects, setProjects] = useState<Project[]>();

  useEffect(() => {
    api<Project[]>("/api/projects").then(setProjects).catch(() => setProjects([]));
  }, []);

  return (
    // One column, one rhythm: every section shares the same edges and the same 20px gap.
    // Order follows what matters most in a video studio: where to aim next, then the work itself, then inputs.
    <div className="mx-auto grid max-w-6xl gap-5">
      {/* The two hands, almost touching: the creator and the workshop. Framed like a painting on a gallery wall. */}
      <header className="relative isolate overflow-hidden rounded-2xl border border-border bg-card shadow-card">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/art/creation-touch.webp" alt="" aria-hidden="true" className="absolute inset-0 -z-10 size-full object-cover object-[50%_70%]" />
        <div className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(90deg,#f7f4ee_0%,rgb(247_244_238/0.94)_34%,rgb(247_244_238/0.55)_62%,rgb(247_244_238/0)_100%)]" aria-hidden="true" />
        {/* A gilt mount line just inside the frame. */}
        <div className="pointer-events-none absolute inset-2 rounded-xl border border-gilt/30" aria-hidden="true" />
        <div className="px-6 py-8 sm:px-10 sm:py-10">
          <h1 className="font-display text-[clamp(2rem,3.6vw,2.75rem)] leading-[1.05] text-foreground">
            Welcome back{name ? `, ${name}` : ""}
          </h1>
          <p className="mt-2 max-w-[42ch] text-base leading-relaxed text-[#4d463b]">Find your next story, teach Atelier a style, or pick up a project.</p>
        </div>
      </header>

      <GapsInvite />

      <section aria-labelledby="projects-title" className="surface p-6">
        <SectionHeader
          id="projects-title"
          title="Projects"
          description="Pick up where you left off, or start something new."
          actions={(projects?.length ?? 0) > 7 && (
            <Link href="/projects" className={buttonVariants({ variant: "outline" })}>All projects</Link>
          )}
        />
        <div className="mt-5"><ProjectsGrid projects={projects} limit={7} onProjectsChange={setProjects} /></div>
      </section>

      {/* Stretched row: both panels end on the same line. */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <IdeasPanel />
        <StyleReference />
      </div>
    </div>
  );
}

/** A small way into Content gaps: a miniature of its topic map beside one line of copy. */
function GapsInvite() {
  return (
    <Link href="/gaps" className="surface group flex flex-col items-center gap-3 px-6 py-5 text-center transition-[border-color,box-shadow] sm:flex-row sm:gap-4 sm:text-left duration-150 hover:border-[#cfc6b5] hover:shadow-raised">
      <svg viewBox="0 0 48 48" aria-hidden="true" className="size-12 shrink-0 rounded-md border border-border bg-[#faf8f4] p-1">
        <circle cx="24" cy="24" r="21" fill="none" stroke="var(--gilt)" strokeOpacity="0.45" strokeDasharray="1.5 3" />
        <circle cx="24" cy="24" r="12" fill="none" stroke="var(--gilt)" strokeOpacity="0.35" />
        <circle cx="24" cy="24" r="5" fill="var(--cobalt)" />
        <circle cx="13" cy="18" r="3" fill="var(--cobalt)" />
        <circle cx="35" cy="29" r="3.2" fill="var(--card)" stroke="var(--lamp)" strokeWidth="1.5" strokeDasharray="2 1.6" />
        <circle cx="38" cy="10" r="1.8" fill="var(--ink)" />
        <circle cx="8" cy="36" r="1.8" fill="var(--ink)" />
      </svg>
      <div className="min-w-0 flex-1">
        <h2 className="text-[1.0625rem] font-semibold leading-snug tracking-tight">Content gaps</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">See what creators like you post that you don&apos;t, and get your next reels.</p>
      </div>
      <span className={cn(buttonVariants({ variant: "outline" }), "hidden shrink-0 sm:inline-flex group-hover:border-[#c9bfad]")}>
        Map your profile
      </span>
    </Link>
  );
}

/** The signed-in creator's first name (Firebase sign-in). The demo user has none. */
function useFirstName() {
  const [name, setName] = useState<string>();
  useEffect(() => {
    if (!firebaseAuthEnabled) return;
    return onAuthStateChanged(firebaseAuth(), (user) => setName(user?.displayName?.split(" ")[0] || undefined));
  }, []);
  return name;
}

const isImporting = (asset: VideoAsset) => !asset.ready && !asset.error;

/** Paste a reel, TikTok or YouTube link; it downloads into the style library used in every edit. */
function StyleReference() {
  const [items, setItems] = useState<VideoAsset[]>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const importing = items?.some(isImporting) ?? false;

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      const next = await api<VideoAsset[]>("/api/library").catch(() => undefined);
      if (cancelled || !next) return;
      setItems(next);
      if (next.some(isImporting)) timer = setTimeout(refresh, 1500);
    }
    void refresh();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [importing]);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const url = String(new FormData(form).get("url") ?? "").trim();
    setPending(true);
    setError("");
    try {
      const asset = await api<VideoAsset>("/api/library", json({ url }));
      setItems((current) => [asset, ...(current ?? []).filter((entry) => entry.id !== asset.id)]);
      form.reset();
    } catch (failure) {
      setError(message(failure));
    } finally {
      setPending(false);
    }
  }

  const recent = [...(items ?? [])].reverse().slice(0, 3);
  const reduce = useReducedMotion();

  return (
    <section aria-labelledby="reference-title" className="surface flex flex-col p-6">
      <SectionHeader
        id="reference-title"
        title="Add a style reference"
        description="Paste a reel you love. Atelier learns its pacing, captions and look, and uses them in every edit."
      />
      <form onSubmit={add} className="mt-5 flex items-center gap-2">
        <div className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-md border border-input bg-card px-3 shadow-xs transition-[border-color,box-shadow] hover:border-[#c9bfad] focus-within:border-cobalt focus-within:shadow-[var(--shadow-xs),var(--shadow-focus)]">
          <Link2 size={15} className="shrink-0 text-muted-foreground" aria-hidden="true" />
          <input name="url" type="url" required aria-label="Video link" placeholder="Instagram, TikTok or YouTube link"
            className="h-full min-w-0 flex-1 bg-transparent text-sm placeholder:text-[#a39a8b] focus-visible:outline-none!" />
        </div>
        <Button type="submit" disabled={pending} className="min-h-10">
          {pending && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}Add
        </Button>
      </form>
      {error && <p role="alert" className="mt-3 flex items-center gap-2 text-sm text-destructive"><AlertCircle size={15} aria-hidden="true" />{error}</p>}

      {recent.length > 0 && (
        <ul className="mt-5 flex flex-col divide-y divide-border rounded-md border border-border">
          <AnimatePresence initial={false}>
            {recent.map((asset) => (
              <motion.li
                key={asset.id}
                initial={reduce ? false : { opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                className="overflow-hidden"
              >
                <div className="flex items-center gap-3 px-3 py-2.5">
                  <span className={cn("grid size-7 shrink-0 place-items-center rounded-md",
                    asset.error ? "bg-destructive/10 text-destructive" : asset.ready ? "bg-aurora/12 text-aurora" : "bg-lamp/15 text-ochre")}>
                    {asset.error ? <AlertCircle size={14} aria-hidden="true" /> : asset.ready ? <Check size={14} strokeWidth={2.5} aria-hidden="true" /> : <Loader2 size={14} className="animate-spin" aria-hidden="true" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{asset.filename}</p>
                    <p className="truncate text-[0.8125rem] text-muted-foreground">{asset.error ?? (asset.ready ? "In your style library" : "Downloading…")}</p>
                  </div>
                </div>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
      <Link href="/library" className="mt-auto self-start rounded-sm pt-5 text-sm font-medium text-cobalt underline-offset-4 hover:underline">Open style library</Link>
    </section>
  );
}
