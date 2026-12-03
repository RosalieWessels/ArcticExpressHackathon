"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Film } from "lucide-react";
import { api, json, message } from "@/components/api";
import { Button } from "@/components/ui/button";
import type { CreativeProfile, Project } from "@/types";

export function Dashboard() {
  const router = useRouter();
  const [projects, setProjects] = useState<Project[]>();
  const [profiles, setProfiles] = useState<CreativeProfile[]>([]);
  const [billing, setBilling] = useState<{ credits: number; editCost: number }>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    Promise.all([
      api<Project[]>("/api/projects"), api<CreativeProfile[]>("/api/profiles"),
      api<{ credits: number; editCost: number }>("/api/billing"),
    ]).then(([nextProjects, nextProfiles, nextBilling]) => {
      setProjects(nextProjects);
      setProfiles(nextProfiles);
      setBilling(nextBilling);
    }).catch((failure) => setError(message(failure)));
  }, []);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      const project = await api<Project>("/api/projects", json({
        title: form.get("title"),
        creativeProfileId: form.get("profile") || undefined,
      }));
      router.push(`/projects/${project.id}`);
    } catch (failure) {
      setError(message(failure));
    } finally {
      setPending(false);
    }
  }

  async function checkout() {
    setPending(true);
    setError("");
    try {
      const result = await api<{ mode: "mock"; credits: number } | { mode: "test"; checkoutUrl: string }>(
        "/api/billing/checkout", { method: "POST" },
      );
      if (result.mode === "test") window.location.assign(result.checkoutUrl);
      else setBilling((current) => current && { ...current, credits: result.credits });
    } catch (failure) {
      setError(message(failure));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <div className="page-head">
        <h1>Projects</h1>
        {billing && <div className="credit-summary">
          <span role="status">{billing.credits} credits</span>
          <Button variant="outline" type="button" onClick={checkout} disabled={pending}>Add credits</Button>
        </div>}
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="studio-grid">
        <section className="panel">
          <h2>Project library</h2>
          {!projects && !error && <p className="muted">Loading projects…</p>}
          {projects?.length === 0 && <p className="muted">Create a project to start an edit.</p>}
          <ul className="item-list">
            {projects?.map((project) => (
              <li key={project.id}>
                <Link className="project-link" href={`/projects/${project.id}`}>
                  <Film size={20} aria-hidden="true" /> <span>{project.title}</span>
                  {project.creativeProfileId && <small>{profiles.find((profile) => profile.id === project.creativeProfileId)?.name}</small>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
        <section className="panel">
          <h2>New project</h2>
          <form onSubmit={create} className="form-stack">
            <label>Project title<input name="title" required maxLength={120} placeholder="e.g. Arctic field notes" /></label>
            <label>Creative profile<select name="profile">
              <option value="">Use project instructions only</option>
              {profiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.name}</option>)}
            </select></label>
            <Button disabled={pending}>Create project</Button>
          </form>
        </section>
      </div>
    </>
  );
}
