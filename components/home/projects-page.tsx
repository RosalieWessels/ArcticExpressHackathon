"use client";

import { useEffect, useState } from "react";
import { api } from "@/components/api";
import { PageHeader, Plaque } from "./page-header";
import { ProjectsGrid } from "./projects-grid";
import type { Project } from "@/types";

export function ProjectsPage() {
  const [projects, setProjects] = useState<Project[]>();
  useEffect(() => {
    api<Project[]>("/api/projects").then(setProjects).catch(() => setProjects([]));
  }, []);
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
      <ProjectsGrid projects={projects} />
    </div>
  );
}
