"use client";

import { useEffect, useState, type FormEvent } from "react";
import { api, json, message } from "@/components/api";
import { Button } from "@/components/ui/button";
import type { CreativeProfile } from "@/types";

export function Profiles() {
  const [profiles, setProfiles] = useState<CreativeProfile[]>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    api<CreativeProfile[]>("/api/profiles").then(setProfiles).catch((failure) => setError(message(failure)));
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const fields = new FormData(element);
    setError("");
    setPending(true);
    try {
      const profile = await api<CreativeProfile>("/api/profiles", json({
        name: fields.get("name"), description: fields.get("description"),
        traits: String(fields.get("traits") || "").split(",").map((trait) => trait.trim()).filter(Boolean),
      }));
      setProfiles((existing) => [...(existing ?? []), profile]);
      element.reset();
    } catch (failure) {
      setError(message(failure));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <div className="page-head"><h1>Creative profiles</h1></div>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="studio-grid">
        <section className="panel">
          <h2>Your styles</h2>
          {!profiles && !error && <p className="muted">Loading profiles…</p>}
          <ul className="item-list profiles">
            {profiles?.map((profile) => <li key={profile.id}>
              <h3>{profile.name}</h3>
              <p>{profile.description}</p>
              <ul className="traits">{profile.traits.map((trait, index) => <li key={`${trait}-${index}`}>{trait}</li>)}</ul>
            </li>)}
          </ul>
        </section>
        <section className="panel">
          <h2>Add a profile</h2>
          <form onSubmit={save} className="form-stack">
            <label>Style name<input name="name" required maxLength={80} /></label>
            <label>Description<textarea name="description" required maxLength={400} rows={3} /></label>
            <label>Traits, separated by commas<input name="traits" placeholder="Patient pacing, natural sound" /></label>
            <Button disabled={pending}>Save profile</Button>
          </form>
        </section>
      </div>
    </>
  );
}
