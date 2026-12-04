"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { api, json, message } from "@/components/api";
import { PageHeader, SectionHeader } from "@/components/home/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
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
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Creative profiles" description="Describe the editing styles you work in. Atelier follows them in your edits." />
      {error && <p role="alert" className="error">{error}</p>}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22.5rem]">
        <section aria-labelledby="your-styles-title">
          <SectionHeader
            id="your-styles-title"
            title="Your styles"
            description="Each profile names a style, what it feels like and the traits that define it."
            actions={profiles && profiles.length > 0 && <span className="text-[0.8125rem] tabular-nums text-muted-foreground">{profiles.length} {profiles.length === 1 ? "profile" : "profiles"}</span>}
          />
          {!profiles && !error && (
            <div className="mt-4">
              <p className="sr-only" role="status">Loading profiles…</p>
              <div aria-hidden="true" className="grid gap-3">
                {[0, 1].map((index) => (
                  <div key={index} className="surface space-y-2.5 p-5"><Skeleton className="h-5 w-1/3" /><Skeleton className="h-4 w-4/5" /><Skeleton className="h-6 w-1/2" /></div>
                ))}
              </div>
            </div>
          )}
          {profiles && !profiles.length && (
            <p className="surface mt-4 px-6 py-10 text-center text-sm text-muted-foreground">No profiles yet. Add your first style with the form.</p>
          )}
          <ul className="mt-4 grid gap-3">
            {profiles?.map((profile) => <li key={profile.id} className="surface p-5">
              <h3 className="text-[1.0625rem] font-semibold leading-snug tracking-tight">{profile.name}</h3>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{profile.description}</p>
              <ul className="traits">{profile.traits.map((trait, index) => <li key={`${trait}-${index}`}>{trait}</li>)}</ul>
            </li>)}
          </ul>
        </section>
        <section aria-labelledby="add-profile-title" className="surface p-5 sm:p-6 lg:sticky lg:top-6">
          <SectionHeader id="add-profile-title" title="Add a profile" description="A few words are enough." />
          <form onSubmit={save} className="form-stack mt-5">
            <label>Style name<input name="name" required maxLength={80} /></label>
            <label>Description<textarea name="description" required maxLength={400} rows={3} /></label>
            <label>Traits, separated by commas<input name="traits" placeholder="Patient pacing, natural sound" /></label>
            <Button disabled={pending} className="w-full">
              {pending && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}Save profile
            </Button>
          </form>
        </section>
      </div>
    </div>
  );
}
