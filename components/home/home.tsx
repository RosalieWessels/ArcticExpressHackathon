"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { onAuthStateChanged } from "firebase/auth";
import { AlertCircle, ArrowRight, Check, Link2, Loader2 } from "lucide-react";
import { api, json, message } from "@/components/api";
import { IdeasPanel } from "@/components/ideas/ideas";
import { firebaseAuth, firebaseAuthEnabled } from "@/lib/firebase/client";
import { cn } from "@/lib/utils";
import { ProjectsGrid } from "./projects-grid";
import type { Project, VideoAsset } from "@/types";

export function Home() {
  const name = useFirstName();
  const [projects, setProjects] = useState<Project[]>();

  useEffect(() => {
    api<Project[]>("/api/projects").then(setProjects).catch(() => setProjects([]));
  }, []);

  return (
    <div className="mx-auto max-w-6xl">
      {/* The brand moment: a small live aurora behind the greeting, the same sky as the homepage. */}
      {/* The two hands, almost touching: the creator and the workshop. */}
      <header className="relative isolate overflow-hidden rounded-[28px] border border-gilt/40 px-7 pb-9 pt-14 sm:px-10 sm:pt-20">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/art/creation-touch.webp" alt="" aria-hidden="true" className="absolute inset-0 -z-10 size-full object-cover object-[50%_70%]" />
        <div className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-r from-snow/95 via-snow/70 to-snow/10" aria-hidden="true" />
        <h1 className="relative font-display text-[clamp(2.2rem,4.6vw,3.6rem)] leading-[1.02] tracking-[-0.005em] ">
          Welcome back{name ? `, ${name}` : ""}
        </h1>
        <p className="relative mt-3 max-w-[40ch] text-lg text-muted-foreground">Find your next story, teach Atelier a style, or pick up a project.</p>
      </header>

      <div className="mt-5 grid items-start gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <IdeasPanel />
        <StyleReference />
      </div>

      <GapsInvite />

      <section aria-labelledby="projects-title" className="mt-12">
        <div className="flex items-baseline justify-between">
          <h2 id="projects-title" className="font-display text-xl tracking-[-0.005em]">Projects</h2>
          {(projects?.length ?? 0) > 7 && <Link href="/projects" className="text-sm text-muted-foreground hover:text-foreground">All projects</Link>}
        </div>
        <div className="mt-4"><ProjectsGrid projects={projects} limit={7} /></div>
      </section>
    </div>
  );
}

/** A small way into Content gaps: a miniature of its topic map beside one line of copy. */
function GapsInvite() {
  return (
    <Link href="/gaps" className="group mt-4 flex items-center gap-4 rounded-[22px] border border-border bg-card px-6 py-4 transition-colors hover:border-gilt/60">
      <svg viewBox="0 0 48 48" aria-hidden="true" className="size-11 shrink-0">
        <circle cx="24" cy="24" r="21" fill="none" stroke="var(--gilt)" strokeOpacity="0.45" strokeDasharray="1.5 3" />
        <circle cx="24" cy="24" r="12" fill="none" stroke="var(--gilt)" strokeOpacity="0.35" />
        <circle cx="24" cy="24" r="5" fill="var(--cobalt)" />
        <circle cx="13" cy="18" r="3" fill="var(--cobalt)" />
        <circle cx="35" cy="29" r="3.2" fill="var(--card)" stroke="var(--lamp)" strokeWidth="1.5" strokeDasharray="2 1.6" />
        <circle cx="38" cy="10" r="1.8" fill="var(--ink)" />
        <circle cx="8" cy="36" r="1.8" fill="var(--ink)" />
      </svg>
      <div className="min-w-0 flex-1">
        <h2 className="font-display text-lg leading-tight">Content gaps</h2>
        <p className="text-sm text-muted-foreground">See what creators like you post that you don&apos;t, and get your next reels.</p>
      </div>
      <span className="hidden shrink-0 items-center gap-1.5 text-sm font-semibold sm:flex">
        Map your profile<ArrowRight size={15} aria-hidden="true" className="transition-transform group-hover:translate-x-0.5" />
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

  return (
    <section aria-labelledby="reference-title" className="flex flex-col rounded-[22px] border border-border bg-card p-6">
      <h2 id="reference-title" className="font-display text-xl tracking-[-0.005em]">Add a style reference</h2>
      <p className="mt-1 text-muted-foreground">Paste a reel you love. Atelier learns its pacing, captions and look, and uses them in every edit.</p>
      <form onSubmit={add} className="mt-4 flex items-center gap-2 rounded-full border border-input bg-background/60 py-1 pl-4 pr-1 focus-within:border-foreground/60">
        <Link2 size={16} className="shrink-0 text-muted-foreground" aria-hidden="true" />
        <input name="url" type="url" required aria-label="Video link" placeholder="Instagram, TikTok or YouTube link"
          className="min-w-0 flex-1 bg-transparent py-1.5 placeholder:text-muted-foreground focus:outline-none" />
        <button type="submit" disabled={pending} className="flex items-center gap-1.5 rounded-full bg-primary px-4 py-1.5 text-sm font-semibold text-primary-foreground disabled:opacity-50">
          {pending && <Loader2 size={13} className="animate-spin" aria-hidden="true" />}Add
        </button>
      </form>
      {error && <p role="alert" className="mt-3 flex items-center gap-2 text-sm text-destructive"><AlertCircle size={15} aria-hidden="true" />{error}</p>}

      {recent.length > 0 && (
        <ul className="mt-5 flex flex-col">
          {recent.map((asset) => (
            <li key={asset.id} className="flex items-center gap-3 border-t border-border py-3">
              <span className={cn("grid size-7 shrink-0 place-items-center rounded-full",
                asset.error ? "bg-destructive/15 text-destructive" : asset.ready ? "bg-aurora/15 text-aurora" : "bg-lamp/15 text-lamp")}>
                {asset.error ? <AlertCircle size={14} aria-hidden="true" /> : asset.ready ? <Check size={14} strokeWidth={3} aria-hidden="true" /> : <Loader2 size={14} className="animate-spin" aria-hidden="true" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{asset.filename}</p>
                <p className="truncate text-xs text-muted-foreground">{asset.error ?? (asset.ready ? "In your style library" : "Downloading…")}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Link href="/library" className="mt-5 self-start text-sm font-semibold underline-offset-4 hover:underline">Open style library</Link>
    </section>
  );
}
