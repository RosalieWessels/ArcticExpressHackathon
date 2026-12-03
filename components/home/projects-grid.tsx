"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Clapperboard, Loader2, Plus } from "lucide-react";
import { api, json, message } from "@/components/api";
import type { Project } from "@/types";

const dateFormat = new Intl.DateTimeFormat("en", { day: "numeric", month: "short" });

/** Project tiles plus a "New project" tile that names and opens a project in one step. */
export function ProjectsGrid({ projects, limit }: { projects?: Project[]; limit?: number }) {
  const router = useRouter();
  const [naming, setNaming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const shown = limit ? projects?.slice(0, limit) : projects;

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = String(new FormData(event.currentTarget).get("title") ?? "").trim();
    if (!title) return;
    setPending(true);
    setError("");
    try {
      const project = await api<Project>("/api/projects", json({ title }));
      router.push(`/projects/${project.id}`);
    } catch (failure) {
      setError(message(failure));
      setPending(false);
    }
  }

  return (
    <div>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(13rem,1fr))]">
        <li>
          {naming ? (
            <form onSubmit={create} className="flex h-full min-h-36 flex-col justify-between gap-3 rounded-2xl border border-foreground/70 bg-card p-4">
              <input
                name="title"
                autoFocus
                required
                maxLength={120}
                aria-label="Project name"
                placeholder="Name your project"
                onKeyDown={(event) => { if (event.key === "Escape") setNaming(false); }}
                className="w-full bg-transparent text-[0.95rem] font-semibold placeholder:font-normal placeholder:text-muted-foreground focus:outline-none"
              />
              <div className="flex items-center justify-between gap-2">
                <button type="button" onClick={() => setNaming(false)} className="text-sm text-muted-foreground hover:text-foreground">Cancel</button>
                <button type="submit" disabled={pending} className="flex items-center gap-1.5 rounded-full bg-primary px-3.5 py-1.5 text-sm font-semibold text-primary-foreground disabled:opacity-50">
                  {pending && <Loader2 size={13} className="animate-spin" aria-hidden="true" />}Open studio
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setNaming(true)}
              className="flex h-full min-h-36 w-full flex-col items-start justify-between rounded-2xl border border-dashed border-foreground/25 p-4 text-left transition-colors hover:border-foreground/60 hover:bg-card/60"
            >
              <span className="grid size-9 place-items-center rounded-full bg-primary text-primary-foreground"><Plus size={18} aria-hidden="true" /></span>
              <span className="font-semibold">New project</span>
            </button>
          )}
        </li>
        {shown?.map((project) => (
          <li key={project.id}>
            <Link href={`/projects/${project.id}`} className="group flex h-full min-h-36 flex-col justify-between rounded-2xl border border-border bg-card p-4 transition-colors hover:border-foreground/40">
              <span className="grid size-9 place-items-center rounded-xl bg-secondary text-muted-foreground transition-colors group-hover:text-foreground">
                <Clapperboard size={17} aria-hidden="true" />
              </span>
              <span>
                <span className="line-clamp-2 font-semibold leading-snug">{project.title}</span>
                <span className="mt-0.5 block text-sm text-muted-foreground">{dateFormat.format(new Date(project.createdAt))}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {!projects && <p className="mt-3 text-sm text-muted-foreground">Loading projects…</p>}
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
    </div>
  );
}
