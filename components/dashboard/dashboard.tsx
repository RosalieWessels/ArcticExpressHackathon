"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Film } from "lucide-react";
import { api, json, message } from "@/components/api";
import { Button } from "@/components/ui/button";
import { BillingPanel, type Billing } from "./billing-panel";
import { ConnectClaude } from "./connect-claude";
import { TrendRadar } from "./trend-radar";
import { StyleMarketplace, type StyleView } from "@/components/marketplace/style-marketplace";
import { EarningsPanel } from "@/components/marketplace/earnings-panel";
import type { CreativeProfile, Project } from "@/types";

export function Dashboard() {
  const router = useRouter();
  const [projects, setProjects] = useState<Project[]>();
  const [profiles, setProfiles] = useState<CreativeProfile[]>([]);
  const [billing, setBilling] = useState<Billing>();
  const [styles, setStyles] = useState<StyleView[]>([]);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    Promise.all([
      api<Project[]>("/api/projects"), api<CreativeProfile[]>("/api/profiles"),
      api<Billing>("/api/billing"),
    ]).then(([nextProjects, nextProfiles, nextBilling]) => {
      setProjects(nextProjects);
      setProfiles(nextProfiles);
      setBilling(nextBilling);
    }).catch((failure) => setError(message(failure)));
  }, []);

  const refreshBilling = useCallback(async () => {
    setBilling(await api<Billing>("/api/billing"));
  }, []);

  // Styles the user does not own; their own listed styles already appear among their profiles.
  const marketplaceStyles = styles.filter((style) => !profiles.some((profile) => profile.id === style.id));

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

  return (
    <>
      <div className="page-head">
        <h1>Projects</h1>
        {billing && <div className="credit-summary">
          <span role="status">{billing.credits} credits</span>
          <a className="studio-button studio-button-outline" href="#billing">Add credits</a>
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
                  {project.creativeProfileId && <small>{profiles.find((profile) => profile.id === project.creativeProfileId)?.name
                    ?? styles.find((style) => style.id === project.creativeProfileId)?.name}</small>}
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
              {marketplaceStyles.length > 0 && <optgroup label="Marketplace styles">
                {marketplaceStyles.map((style) => (
                  <option key={style.id} value={style.id} disabled={!style.unlocked}>
                    {style.name} by {style.authorName}{style.unlocked ? "" : " (locked)"}
                  </option>
                ))}
              </optgroup>}
            </select></label>
            {marketplaceStyles.some((style) => !style.unlocked) && <small>Locked styles can be unlocked in the style marketplace below.</small>}
            <Button disabled={pending}>Create project</Button>
          </form>
        </section>
      </div>
      <TrendRadar />
      <ConnectClaude />
      {billing && <BillingPanel billing={billing} onRefresh={refreshBilling} />}
      <StyleMarketplace onStylesChange={setStyles} />
      <EarningsPanel />
    </>
  );
}
