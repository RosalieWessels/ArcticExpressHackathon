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
      <h1 className="font-wide text-[clamp(2rem,4vw,3rem)] font-[780] leading-[1.05] tracking-[-0.02em]">Projects</h1>
      <div className="mt-8"><ProjectsGrid projects={projects} /></div>
    </div>
  );
}
