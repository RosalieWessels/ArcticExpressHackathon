"use client";

import { useRef, useState, type Dispatch, type FormEvent, type SetStateAction } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Copy, ExternalLink, Loader2, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { api, json, message } from "@/components/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { Project } from "@/types";

const dateFormat = new Intl.DateTimeFormat("en", { day: "numeric", month: "short" });
const ease = [0.16, 1, 0.3, 1] as const;
const inputClass = "h-10 w-full rounded-md border border-input bg-card px-3 text-[0.9375rem] shadow-xs transition-[border-color,box-shadow] placeholder:text-[#a39a8b] hover:border-[#c9bfad] focus-visible:border-cobalt focus-visible:shadow-[var(--shadow-xs),var(--shadow-focus)] focus-visible:outline-none!";

type SetProjects = Dispatch<SetStateAction<Project[] | undefined>>;

/**
 * Project tiles plus a "New project" tile that names and opens a project in one step. Each tile has a menu to
 * open, rename, duplicate or delete the project; changes are written back through `onProjectsChange`.
 */
export function ProjectsGrid({ projects, limit, onProjectsChange }: {
  projects?: Project[];
  limit?: number;
  onProjectsChange?: SetProjects;
}) {
  const router = useRouter();
  const reduce = useReducedMotion();
  const [naming, setNaming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [renaming, setRenaming] = useState<Project>();
  const [deleting, setDeleting] = useState<Project>();
  const [duplicating, setDuplicating] = useState<string>();
  // A dialog chosen from a tile's menu opens once the menu has closed; opened sooner, the closing menu takes focus back.
  const afterMenu = useRef<() => void>(undefined);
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

  async function duplicate(project: Project) {
    setDuplicating(project.id);
    setError("");
    try {
      const copy = await api<Project>(`/api/projects/${project.id}/duplicate`, { method: "POST" });
      if (onProjectsChange) onProjectsChange((list) => list && [copy, ...list]);
      else router.refresh();
    } catch (failure) {
      setError(message(failure));
    } finally {
      setDuplicating(undefined);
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
                    className={cn("mt-3", inputClass)}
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
        <AnimatePresence initial={false}>
          {shown?.map((project) => (
            <motion.li
              key={project.id}
              layout={!reduce}
              initial={reduce ? false : { opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={reduce ? undefined : { opacity: 0, scale: 0.97 }}
              transition={{ duration: 0.2, ease }}
              className="group/card relative"
            >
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
              {/* Outside the link: a button inside an anchor is invalid and would also open the project. */}
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label={`Actions for ${project.title}`}
                    disabled={duplicating === project.id}
                    className="absolute right-4 top-4 grid size-8 place-items-center rounded-md border border-border bg-card/95 text-foreground shadow-xs transition-[opacity,background-color] duration-150 hover:bg-card focus-visible:opacity-100 focus-visible:shadow-[var(--shadow-xs),var(--shadow-focus)] focus-visible:outline-none data-[state=open]:opacity-100 disabled:opacity-100 sm:opacity-0 sm:group-hover/card:opacity-100 [@media(hover:none)]:opacity-100"
                  >
                    {duplicating === project.id
                      ? <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                      : <MoreHorizontal size={16} aria-hidden="true" />}
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  className="min-w-[10.5rem]"
                  onCloseAutoFocus={(event) => {
                    const open = afterMenu.current;
                    if (!open) return;
                    event.preventDefault();
                    afterMenu.current = undefined;
                    open();
                  }}
                >
                  <DropdownMenuItem asChild>
                    <Link href={`/projects/${project.id}`}><ExternalLink />Open</Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => { afterMenu.current = () => setRenaming(project); }}><Pencil />Rename</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => duplicate(project)}><Copy />Duplicate</DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onSelect={() => { afterMenu.current = () => setDeleting(project); }}><Trash2 />Delete</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </motion.li>
          ))}
        </AnimatePresence>
        {!projects && [0, 1, 2].map((index) => (
          <li key={`skeleton-${index}`} aria-hidden="true" className="overflow-hidden rounded-lg border border-border bg-card">
            <Skeleton className="aspect-video rounded-none" />
            <div className="space-y-2 p-3.5"><Skeleton className="h-4 w-3/4" /><Skeleton className="h-3.5 w-1/3" /></div>
          </li>
        ))}
      </ul>
      {!projects && <p className="sr-only" role="status">Loading projects…</p>}
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      <RenameDialog
        project={renaming}
        onClose={() => setRenaming(undefined)}
        onRenamed={(updated) => {
          if (onProjectsChange) onProjectsChange((list) => list?.map((item) => item.id === updated.id ? updated : item));
          else router.refresh();
        }}
      />
      <DeleteDialog
        project={deleting}
        onClose={() => setDeleting(undefined)}
        onDeleted={(id) => {
          if (onProjectsChange) onProjectsChange((list) => list?.filter((item) => item.id !== id));
          else router.refresh();
        }}
      />
    </div>
  );
}

function RenameDialog({ project, onClose, onRenamed }: {
  project?: Project;
  onClose: () => void;
  onRenamed: (project: Project) => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const close = () => { if (!pending) { setError(""); onClose(); } };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!project) return;
    const title = String(new FormData(event.currentTarget).get("title") ?? "").trim();
    if (!title) return;
    if (title === project.title) return close();
    setPending(true);
    setError("");
    try {
      const updated = await api<Project>(`/api/projects/${project.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title }),
      });
      onRenamed(updated);
      onClose();
    } catch (failure) {
      setError(message(failure));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={!!project} onOpenChange={(open) => { if (!open) close(); }}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Rename project</DialogTitle>
            <DialogDescription>The new name shows on the dashboard and in the studio.</DialogDescription>
          </DialogHeader>
          <input
            key={project?.id}
            name="title"
            autoFocus
            required
            maxLength={120}
            aria-label="Project name"
            defaultValue={project?.title}
            onFocus={(event) => event.currentTarget.select()}
            className={inputClass}
          />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close} disabled={pending}>Cancel</Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DeleteDialog({ project, onClose, onDeleted }: {
  project?: Project;
  onClose: () => void;
  onDeleted: (id: string) => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const close = () => { if (!pending) { setError(""); onClose(); } };

  async function remove() {
    if (!project) return;
    setPending(true);
    setError("");
    try {
      await api(`/api/projects/${project.id}`, { method: "DELETE" });
      onDeleted(project.id);
      onClose();
    } catch (failure) {
      setError(message(failure));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={!!project} onOpenChange={(open) => { if (!open) close(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Delete &ldquo;{project?.title}&rdquo;?</DialogTitle>
          <DialogDescription>
            Its footage, references and every edited version go with it. Clips you also use in another project stay there.
            This can&rsquo;t be undone.
          </DialogDescription>
        </DialogHeader>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={close} disabled={pending} autoFocus>Cancel</Button>
          <Button type="button" variant="destructive" onClick={remove} disabled={pending}>
            {pending ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Trash2 size={14} aria-hidden="true" />}
            Delete project
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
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
