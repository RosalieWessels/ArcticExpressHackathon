"use client";

import { useEffect, useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { api } from "@/components/api";
import { cn } from "@/lib/utils";
import { PageHeader, Plaque } from "./page-header";
import { ProjectsGrid } from "./projects-grid";
import type { Project } from "@/types";

const sorts = [
  { id: "newest", label: "Newest" },
  { id: "oldest", label: "Oldest" },
  { id: "name", label: "Name" },
] as const;
type Sort = typeof sorts[number]["id"];

const compare: Record<Sort, (a: Project, b: Project) => number> = {
  newest: (a, b) => b.createdAt.localeCompare(a.createdAt),
  oldest: (a, b) => a.createdAt.localeCompare(b.createdAt),
  name: (a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base", numeric: true }),
};

export function ProjectsPage() {
  const [projects, setProjects] = useState<Project[]>();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("newest");

  useEffect(() => {
    api<Project[]>("/api/projects").then(setProjects).catch(() => setProjects([]));
  }, []);

  const shown = useMemo(() => {
    if (!projects) return undefined;
    const needle = query.trim().toLowerCase();
    return projects.filter((project) => !needle || project.title.toLowerCase().includes(needle)).sort(compare[sort]);
  }, [projects, query, sort]);

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Projects"
        description={<>Everything you&rsquo;re making, from first footage to final cut.</>}
        actions={
          // A painter at work in his studio: Vermeer, The Art of Painting.
          <Plaque
            src="/art/art-of-painting.webp"
            alt="Vermeer's The Art of Painting: an artist at his easel in a sunlit studio."
            caption="Vermeer, about 1667"
            position="62% 60%"
          />
        }
      />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <label className="relative min-w-0 basis-full sm:max-w-xs sm:basis-auto sm:flex-1">
          <span className="sr-only">Search projects</span>
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Escape") setQuery(""); }}
            placeholder="Search projects"
            className="h-9 w-full rounded-md border border-input bg-card pl-9 pr-8 text-sm shadow-xs transition-[border-color,box-shadow] placeholder:text-[#a39a8b] hover:border-[#c9bfad] focus-visible:border-cobalt focus-visible:shadow-[var(--shadow-xs),var(--shadow-focus)] focus-visible:outline-none! [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X size={14} aria-hidden="true" />
            </button>
          )}
        </label>
        <div role="group" aria-label="Sort projects" className="inline-flex rounded-md border border-input bg-card p-0.5 shadow-xs">
          {sorts.map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={sort === option.id}
              onClick={() => setSort(option.id)}
              className={cn(
                "h-8 rounded-[5px] px-3 text-[0.8125rem] font-medium transition-colors",
                sort === option.id ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
        {projects && (
          <p className="ml-auto text-[0.8125rem] tabular-nums text-muted-foreground" aria-live="polite">
            {query ? `${shown?.length ?? 0} of ${projects.length}` : projects.length} {projects.length === 1 ? "project" : "projects"}
          </p>
        )}
      </div>
      <ProjectsGrid projects={shown} onProjectsChange={setProjects} />
      {query && shown?.length === 0 && (
        <p className="mt-4 text-sm text-muted-foreground">No projects match &ldquo;{query.trim()}&rdquo;.</p>
      )}
    </div>
  );
}
