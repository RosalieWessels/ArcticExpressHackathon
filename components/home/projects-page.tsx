"use client";

import { useEffect, useState } from "react";
import { api } from "@/components/api";
import { ProjectsGrid } from "./projects-grid";
import type { Project } from "@/types";

export function ProjectsPage() {
  const [projects, setProjects] = useState<Project[]>();
  useEffect(() => {
    api<Project[]>("/api/projects").then(setProjects).catch(() => setProjects([]));
  }, []);
  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex items-end justify-between gap-8">
        <div>
          <h1 className="font-display text-[clamp(2rem,4vw,3rem)] leading-[1.05]">Projects</h1>
          <p className="mt-3 max-w-[44ch] text-lg text-muted-foreground">Everything you&rsquo;re making, from first footage to final cut.</p>
        </div>
        {/* A painter at work in his studio: Vermeer, The Art of Painting. */}
        <figure className="hidden shrink-0 md:block">
          <div className="rounded-[14px] border border-gilt/60 p-1.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/art/art-of-painting.webp" alt="Vermeer's The Art of Painting: an artist at his easel in a sunlit studio." loading="lazy"
              className="h-40 w-32 rounded-[10px] object-cover object-[62%_60%]" />
          </div>
          <figcaption className="mt-1.5 text-center text-xs text-muted-foreground">Vermeer, about 1667</figcaption>
        </figure>
      </div>
      <div className="mt-8"><ProjectsGrid projects={projects} /></div>
    </div>
  );
}
