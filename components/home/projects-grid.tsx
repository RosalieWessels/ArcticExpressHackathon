"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Loader2, Plus } from "lucide-react";
import { api, json, message } from "@/components/api";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { Project } from "@/types";

const dateFormat = new Intl.DateTimeFormat("en", { day: "numeric", month: "short" });
const ease = [0.16, 1, 0.3, 1] as const;

/** Project tiles plus a "New project" tile that names and opens a project in one step. */
export function ProjectsGrid({ projects, limit }: { projects?: Project[]; limit?: number }) {
  const router = useRouter();
  const reduce = useReducedMotion();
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
      <ul className="grid grid-cols-1 gap-4 min-[440px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
        <li className="min-h-[12.5rem]">
          <AnimatePresence mode="wait" initial={false}>
            {naming ? (
              <motion.form
                key="naming"
                onSubmit={create}
                initial={reduce ? false : { opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={reduce ? undefined : { opacity: 0 }}
                transition={{ duration: 0.18, ease }}
                className="flex h-full flex-col justify-between gap-4 rounded-lg border border-foreground/30 bg-card p-4 shadow-card"
              >
                <div>
                  <p className="text-sm font-medium text-foreground">New project</p>
                  <p className="mt-0.5 text-[0.8125rem] text-muted-foreground">Name it, then add footage in the studio.</p>
                  <input
                    name="title"
                    autoFocus
                    required
                    maxLength={120}
                    aria-label="Project name"
                    placeholder="Name your project"
                    onKeyDown={(event) => { if (event.key === "Escape") setNaming(false); }}
                    className="mt-3 h-10 w-full rounded-md border border-input bg-card px-3 text-[0.9375rem] shadow-xs transition-[border-color,box-shadow] placeholder:text-[#a39a8b] hover:border-[#c9bfad] focus-visible:border-cobalt focus-visible:shadow-[var(--shadow-xs),var(--shadow-focus)] focus-visible:outline-none!"
                  />
                </div>
                <div className="flex items-center justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setNaming(false)}>Cancel</Button>
                  <Button type="submit" disabled={pending}>
                    {pending && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}Open studio
                  </Button>
                </div>
              </motion.form>
            ) : (
              <motion.button
                key="new"
                type="button"
                onClick={() => setNaming(true)}
                initial={reduce ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={reduce ? undefined : { opacity: 0 }}
                transition={{ duration: 0.15, ease }}
                className="group flex size-full flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-[#cfc6b5] bg-card/40 p-4 text-center transition-colors hover:border-foreground/40 hover:bg-card"
              >
                <span className="grid size-10 place-items-center rounded-md bg-primary text-primary-foreground shadow-[inset_0_1px_0_rgb(255_255_255/0.12),0_1px_2px_rgb(23_20_15/0.2)]">
                  <Plus size={18} aria-hidden="true" />
                </span>
                <span>
                  <span className="block text-sm font-medium text-foreground">New project</span>
                  <span className="mt-0.5 block text-[0.8125rem] text-muted-foreground">Name it and open the studio</span>
                </span>
              </motion.button>
            )}
          </AnimatePresence>
        </li>
        {shown?.map((project) => (
          <li key={project.id}>
            <Link
              href={`/projects/${project.id}`}
              className="group flex h-full flex-col overflow-hidden rounded-lg border border-border bg-card shadow-xs transition-[border-color,box-shadow] duration-150 hover:border-[#cfc6b5] hover:shadow-card"
            >
              <ProjectPoster id={project.id} />
              <span className="flex flex-1 flex-col justify-between gap-2 px-3.5 pb-3.5 pt-3">
                <span className="line-clamp-2 text-sm font-medium leading-snug text-foreground">{project.title}</span>
                <span className="flex items-center justify-between gap-2">
                  <span className="text-[0.8125rem] tabular-nums text-muted-foreground">{dateFormat.format(new Date(project.createdAt))}</span>
                  {project.trend && (
                    <span className="inline-flex items-center gap-1.5 rounded-sm bg-cobalt/[0.08] px-1.5 py-0.5 text-[0.75rem] font-medium text-cobalt">
                      <span className="size-1.5 rounded-full bg-cobalt" aria-hidden="true" />From a story
                    </span>
                  )}
                </span>
              </span>
            </Link>
          </li>
        ))}
        {!projects && [0, 1, 2].map((index) => (
          <li key={`skeleton-${index}`} aria-hidden="true" className="overflow-hidden rounded-lg border border-border bg-card">
            <Skeleton className="aspect-video rounded-none" />
            <div className="space-y-2 p-3.5"><Skeleton className="h-4 w-3/4" /><Skeleton className="h-3.5 w-1/3" /></div>
          </li>
        ))}
      </ul>
      {!projects && <p className="sr-only" role="status">Loading projects…</p>}
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
    </div>
  );
}

/** A stable number from a project id, so each poster keeps its motif and tone between visits. */
function seed(id: string) {
  let hash = 0;
  for (let index = 0; index < id.length; index++) hash = (hash * 31 + id.charCodeAt(index)) >>> 0;
  return hash;
}

const tones = [
  "bg-[linear-gradient(160deg,#f3efe7_0%,#e8e1d3_100%)]",
  "bg-[linear-gradient(160deg,#f2efe9_0%,#e3dfd5_100%)]",
  "bg-[linear-gradient(160deg,#f5efe4_0%,#eadfcb_100%)]",
];

/** A limestone poster for a project without a thumbnail: the doorway arch, a meander or a laurel in gold leaf. */
function ProjectPoster({ id }: { id: string }) {
  const value = seed(id);
  const motif = value % 3;
  return (
    <span className={cn("relative block aspect-video overflow-hidden border-b border-border", tones[(value >>> 3) % tones.length])} aria-hidden="true">
      {/* A fine inner mount line. */}
      <span className="absolute inset-2.5 rounded-[4px] border border-gilt/25" />
      <span className="absolute inset-0 grid place-items-center text-gilt/75 transition-colors duration-150 group-hover:text-gilt">
        {motif === 0 && (
          <svg viewBox="0 0 24 32" className="h-12" fill="none" stroke="currentColor" strokeWidth="0.9">
            <path d="M0.5 12A11.5 11.5 0 0 1 23.5 12Z" />
            <path d="M0.5 12H8V31.5H4A3.5 3.5 0 0 1 0.5 28Z" />
            <path d="M16 12H23.5V28A3.5 3.5 0 0 1 20 31.5H16Z" />
            <circle cx="12" cy="21" r="3.3" fill="currentColor" stroke="none" opacity="0.85" />
          </svg>
        )}
        {motif === 1 && (
          <svg viewBox="0 0 96 16" className="w-28" fill="none" stroke="currentColor" strokeWidth="1">
            <path d="M0 15H96 M0 1H96" />
            {[0, 24, 48, 72].map((x) => <path key={x} d={`M${x + 2} 15V4H${x + 14}V11H${x + 8}V7.5H${x + 11}`} />)}
          </svg>
        )}
        {motif === 2 && (
          <svg viewBox="0 0 80 40" className="w-24" fill="none" stroke="currentColor" strokeWidth="0.9">
            <path d="M40 36C28 34 14 26 6 10 M40 36C52 34 66 26 74 10" />
            {[0, 1, 2, 3].map((index) => {
              const t = 12 + index * 7;
              const y = 32 - index * 6;
              return (
                <g key={index}>
                  <ellipse cx={40 - t} cy={y} rx="5" ry="2" transform={`rotate(-40 ${40 - t} ${y})`} />
                  <ellipse cx={40 + t} cy={y} rx="5" ry="2" transform={`rotate(40 ${40 + t} ${y})`} />
                </g>
              );
            })}
            <circle cx="40" cy="36" r="1.6" fill="currentColor" stroke="none" />
          </svg>
        )}
      </span>
    </span>
  );
}
