"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AlertCircle, Check, ChevronDown, Clapperboard, Copy, ExternalLink, Loader2, Mail, Search, Trash2 } from "lucide-react";
import { api, json, message } from "@/components/api";
import { PageHeader, SectionHeader } from "@/components/home/page-header";
import { Button } from "@/components/ui/button";
import { savePrefill } from "@/components/studio/prefill";
import { cn } from "@/lib/utils";
import type { BrandChannel, BrandLead, BrandLeadStatus, BrandScan, GapAnalysis, Project, ResearchContext } from "@/types";

const ease = [0.16, 1, 0.3, 1] as const;

const statuses: { id: BrandLeadStatus; label: string }[] = [
  { id: "new", label: "New" },
  { id: "contacted", label: "Contacted" },
  { id: "replied", label: "Replied" },
  { id: "negotiating", label: "Negotiating" },
  { id: "won", label: "Won" },
  { id: "passed", label: "Passed" },
];

const statusTone: Record<BrandLeadStatus, string> = {
  new: "bg-muted text-foreground",
  contacted: "bg-cobalt/10 text-cobalt",
  replied: "bg-lamp/15 text-ochre",
  negotiating: "bg-lamp/15 text-ochre",
  won: "bg-aurora/15 text-[#3f6a3b]",
  passed: "bg-muted text-muted-foreground",
};

const stages = [
  { at: 0, label: "Reading your niche" },
  { at: 6, label: "Searching Instagram, YouTube and newsletters for paid sponsorships" },
  { at: 14, label: "Naming the brands that paid" },
  { at: 24, label: "Checking track records and contacts" },
  { at: 40, label: "Writing your pitches" },
];

const fieldShell = "flex h-10 min-w-0 items-center rounded-md border border-input bg-card shadow-xs transition-[border-color,box-shadow] hover:border-[#c9bfad] focus-within:border-cobalt focus-within:shadow-[var(--shadow-xs),var(--shadow-focus)]";
const chip = "inline-flex items-center rounded-[6px] px-1.5 py-0.5 text-[0.75rem] font-medium leading-none";

const signalLabels: Record<string, string> = { "paid partnership": "Paid partnership", sponsored: "Sponsored" };
const channelLabels: Record<BrandChannel, string> = { instagram: "Instagram", youtube: "YouTube", newsletter: "Newsletter" };
const channelPlural: Record<BrandChannel, string> = { instagram: "Instagram", youtube: "YouTube", newsletter: "newsletters" };

function formatAudience(value: number) {
  return value >= 1_000_000 ? `${(value / 1_000_000).toFixed(1).replace(/\.0$/, "")}M` : value >= 1_000 ? `${Math.round(value / 1_000)}K` : String(value);
}

export function BrandDeals() {
  const router = useRouter();
  const [leads, setLeads] = useState<BrandLead[]>();
  const [scans, setScans] = useState<BrandScan[]>([]);
  const [analyses, setAnalyses] = useState<GapAnalysis[]>([]);
  const [handle, setHandle] = useState("");
  const [niche, setNiche] = useState("");
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<BrandLeadStatus>();
  const [open, setOpen] = useState<string>();
  const [fresh, setFresh] = useState<Set<string>>(new Set());

  useEffect(() => {
    api<{ leads: BrandLead[]; scans: BrandScan[] }>("/api/brands")
      .then((data) => {
        setLeads(data.leads);
        setScans(data.scans);
        if (data.scans[0]) setHandle((current) => current || data.scans[0].handle);
      })
      .catch((failure) => { setLeads([]); setError(message(failure)); });
    api<GapAnalysis[]>("/api/gaps").then((list) => {
      setAnalyses(list);
      if (list[0]) setHandle((current) => current || list[0].handle);
    }).catch(() => undefined);
  }, []);

  const cleanHandle = handle.trim().replace(/^@/, "").toLowerCase();
  const hasAnalysis = analyses.some((analysis) => analysis.handle === cleanHandle && analysis.provider === "keenable");

  async function scan(event: FormEvent) {
    event.preventDefault();
    if (!cleanHandle) return;
    setScanning(true);
    setError("");
    try {
      const result = await api<{ scan: BrandScan; leads: BrandLead[] }>("/api/brands", json({ handle: cleanHandle, niche: niche.trim() || undefined }));
      setScans((current) => [result.scan, ...current]);
      setLeads((current) => {
        const byId = new Map((current ?? []).map((lead) => [lead.id, lead]));
        for (const lead of result.leads) byId.set(lead.id, lead);
        return [...byId.values()].sort((a, b) => b.score - a.score);
      });
      setFresh(new Set(result.leads.map((lead) => lead.id)));
      setFilter(undefined);
      setOpen(result.leads[0]?.id);
    } catch (failure) {
      setError(message(failure));
    } finally {
      setScanning(false);
    }
  }

  async function update(lead: BrandLead, patch: { status?: BrandLeadStatus; notes?: string }) {
    const optimistic = { ...lead, ...patch };
    setLeads((current) => current?.map((entry) => (entry.id === lead.id ? optimistic : entry)));
    try {
      const saved = await api<BrandLead>(`/api/brands/${lead.id}`, { ...json(patch), method: "PATCH" });
      setLeads((current) => current?.map((entry) => (entry.id === lead.id ? saved : entry)));
    } catch (failure) {
      setLeads((current) => current?.map((entry) => (entry.id === lead.id ? lead : entry)));
      setError(message(failure));
    }
  }

  async function remove(lead: BrandLead) {
    setLeads((current) => current?.filter((entry) => entry.id !== lead.id));
    try {
      await api(`/api/brands/${lead.id}`, { method: "DELETE" });
    } catch (failure) {
      setLeads((current) => [...(current ?? []), lead].sort((a, b) => b.score - a.score));
      setError(message(failure));
    }
  }

  async function makeVideo(lead: BrandLead, index: number) {
    try {
      const created = await api<{ project: Project; researchContext: ResearchContext; starterPrompt: string }>(
        `/api/brands/${lead.id}/ideas/${index}/project`, { method: "POST" });
      savePrefill(created.project.id, { prompt: created.starterPrompt, researchContext: created.researchContext });
      router.push(`/projects/${created.project.id}`);
    } catch (failure) {
      setError(message(failure));
    }
  }

  const counts = useMemo(() => {
    const map = new Map<BrandLeadStatus, number>();
    for (const lead of leads ?? []) map.set(lead.status, (map.get(lead.status) ?? 0) + 1);
    return map;
  }, [leads]);
  const shown = (leads ?? []).filter((lead) => !filter || lead.status === filter);
  const lastScan = scans[0];

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Brand deals"
        description="Brands that keep paying creators in your niche, with the proof, a way to reach them and a pitch ready to send."
      />

      <section aria-labelledby="scan-title" className="surface p-6">
        <SectionHeader
          id="scan-title"
          title="Find brands"
          description="Keenable searches Instagram, YouTube and newsletters for paid sponsorships in your niche. Only brands that sponsor repeatedly make the list."
        />
        <form onSubmit={scan} className="mt-4 grid gap-3 md:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_auto]">
          <label className={fieldShell}>
            <span className="pl-3 text-sm text-muted-foreground" aria-hidden="true">@</span>
            <input value={handle} onChange={(event) => setHandle(event.target.value)} required maxLength={200} aria-label="Your Instagram handle"
              placeholder="yourhandle" className="h-full min-w-0 flex-1 bg-transparent px-1.5 text-sm outline-none placeholder:text-muted-foreground/70" />
          </label>
          <label className={fieldShell}>
            <input value={niche} onChange={(event) => setNiche(event.target.value)} maxLength={120} aria-label="Your niche (optional)"
              placeholder="Your niche, optional: e.g. AI coding tutorials" className="h-full min-w-0 flex-1 bg-transparent px-3 text-sm outline-none placeholder:text-muted-foreground/70" />
          </label>
          <Button type="submit" disabled={scanning || !cleanHandle} className="h-10 gap-2 px-4">
            {scanning ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Search size={15} aria-hidden="true" />}
            {scanning ? "Searching" : "Find brands"}
          </Button>
        </form>
        <p className="mt-2.5 text-[0.8125rem] text-muted-foreground">
          {cleanHandle && hasAnalysis
            ? `Uses your content gaps analysis of @${cleanHandle}, so creators similar to you count most.`
            : <>Run <a href="/gaps" className="text-foreground underline decoration-foreground/30 underline-offset-[0.2em] hover:decoration-foreground">Content gaps</a> first to include creators similar to you.</>}
          {lastScan && ` Last search: ${lastScan.niche}, ${lastScan.stats.sponsoredPosts} paid placements, ${lastScan.stats.brands} brands.`}
        </p>
        <AnimatePresence>{scanning && <Progress key="progress" />}</AnimatePresence>
      </section>

      {error && <p role="alert" className="mt-6 flex items-center gap-2 text-sm text-destructive"><AlertCircle size={15} aria-hidden="true" />{error}</p>}

      <section aria-labelledby="leads-title" className="surface mt-6 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
          <div>
            <h2 id="leads-title" className="text-[1.0625rem] font-semibold leading-snug tracking-tight">Your leads</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">Best match first. New searches add brands and keep your status and notes.</p>
          </div>
          {(leads?.length ?? 0) > 0 && (
            <div className="inline-flex flex-wrap gap-0.5 rounded-md border border-border bg-muted p-0.5" role="group" aria-label="Filter by status">
              {[{ id: undefined, label: "All" }, ...statuses].map((entry) => {
                const total = entry.id ? counts.get(entry.id) ?? 0 : leads?.length ?? 0;
                if (entry.id && !total) return null;
                return (
                  <button key={entry.id ?? "all"} type="button" onClick={() => setFilter(entry.id)} aria-pressed={filter === entry.id}
                    className={cn("h-7 rounded-[6px] px-2.5 text-[0.8125rem] font-medium transition-colors",
                      filter === entry.id ? "bg-card text-foreground shadow-xs ring-1 ring-border" : "text-muted-foreground hover:text-foreground")}>
                    {entry.label} <span className="tabular-nums text-muted-foreground">{total}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <ol className="divide-y divide-border">
          {shown.map((lead) => (
            <LeadRow key={lead.id} lead={lead} fresh={fresh.has(lead.id)} open={open === lead.id}
              onToggle={() => setOpen((current) => (current === lead.id ? undefined : lead.id))}
              onUpdate={(patch) => void update(lead, patch)} onRemove={() => void remove(lead)} onMake={(index) => makeVideo(lead, index)} />
          ))}
        </ol>
        {!leads && <div className="space-y-px">{[0, 1, 2].map((row) => <div key={row} className="h-[4.5rem] animate-pulse bg-muted/50" />)}</div>}
        {leads && shown.length === 0 && (
          <p className="px-6 py-12 text-center text-sm text-muted-foreground">
            {leads.length ? "No leads with this status." : "No leads yet. Enter your handle above to find brands that sponsor creators like you."}
          </p>
        )}
      </section>
    </div>
  );
}

function Progress() {
  const [elapsed, setElapsed] = useState(0);
  const reduce = useReducedMotion();
  useEffect(() => {
    const started = Date.now();
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 500);
    return () => window.clearInterval(timer);
  }, []);
  const current = stages.reduce((last, stage, index) => (elapsed >= stage.at ? index : last), 0);
  return (
    <motion.div initial={reduce ? false : { opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={reduce ? undefined : { opacity: 0, height: 0 }}
      transition={{ duration: 0.25, ease }} className="overflow-hidden" aria-live="polite">
      <ol className="mt-5 grid gap-2 border-t border-border pt-5 sm:grid-cols-5">
        {stages.map((stage, index) => (
          <li key={stage.label} className={cn("flex items-start gap-2 text-[0.8125rem] leading-snug", index > current ? "text-muted-foreground/60" : "text-foreground")}>
            <span className={cn("mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border",
              index < current ? "border-ink bg-ink text-card" : index === current ? "border-gilt bg-lamp/20" : "border-border")}>
              {index < current ? <Check size={10} strokeWidth={3} /> : index === current ? <span className="size-1.5 animate-pulse rounded-full bg-lamp" /> : null}
            </span>
            {stage.label}
          </li>
        ))}
      </ol>
    </motion.div>
  );
}

function Logo({ lead }: { lead: BrandLead }) {
  const [failed, setFailed] = useState(false);
  return (
    <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-md border border-border bg-card shadow-xs">
      {lead.logo && !failed
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={lead.logo} alt="" className="size-6 object-contain" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
        : <span className="font-display text-lg text-muted-foreground">{lead.name.charAt(0)}</span>}
    </span>
  );
}

function LeadRow({ lead, fresh, open, onToggle, onUpdate, onRemove, onMake }: {
  lead: BrandLead; fresh: boolean; open: boolean; onToggle: () => void;
  onUpdate: (patch: { status?: BrandLeadStatus; notes?: string }) => void; onRemove: () => void; onMake: (index: number) => Promise<void>;
}) {
  const reduce = useReducedMotion();
  const sponsors = lead.sponsorCount;
  return (
    <li className={cn(open && "bg-[#fbfaf7]")}>
      <div className="flex items-center gap-3.5 px-4 py-3.5 sm:px-6">
        <Logo lead={lead} />
        <button type="button" onClick={onToggle} aria-expanded={open} className="group flex min-w-0 flex-1 items-center gap-4 text-left">
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-[0.9375rem] font-semibold text-foreground">{lead.name}</span>
              {lead.category && <span className="text-[0.8125rem] text-muted-foreground">{lead.category}</span>}
              {fresh && <span className={cn(chip, "bg-lamp/15 text-ochre")}>Just found</span>}
            </span>
            <span className="mt-0.5 line-clamp-1 text-[0.8125rem] text-muted-foreground">{lead.fit}</span>
          </span>
          <span className="hidden shrink-0 text-right text-[0.8125rem] sm:block">
            <span className="block font-medium tabular-nums text-foreground">{sponsors} paid placement{sponsors === 1 ? "" : "s"}</span>
            <span className="block text-muted-foreground">{lead.channels.map((channel) => channelLabels[channel]).join(", ")}</span>
          </span>
          <ChevronDown size={16} className={cn("shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden="true" />
        </button>
        <label className="sr-only" htmlFor={`status-${lead.id}`}>Status of {lead.name}</label>
        <select id={`status-${lead.id}`} value={lead.status} onChange={(event) => onUpdate({ status: event.target.value as BrandLeadStatus })}
          className={cn("h-7 shrink-0 cursor-pointer rounded-[6px] border-0 px-2 text-[0.8125rem] font-medium outline-none focus-visible:shadow-[var(--shadow-focus)]", statusTone[lead.status])}>
          {statuses.map((status) => <option key={status.id} value={status.id}>{status.label}</option>)}
        </select>
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={reduce ? false : { opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={reduce ? undefined : { opacity: 0, height: 0 }}
            transition={{ duration: 0.25, ease }} className="overflow-hidden">
            <LeadDetail lead={lead} onUpdate={onUpdate} onRemove={onRemove} onMake={onMake} />
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" onClick={() => { void navigator.clipboard.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); }); }}
      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-2.5 text-[0.8125rem] font-medium shadow-xs transition-colors hover:border-[#c9bfad]">
      {done ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}{done ? "Copied" : label}
    </button>
  );
}

function LeadDetail({ lead, onUpdate, onRemove, onMake }: {
  lead: BrandLead; onUpdate: (patch: { status?: BrandLeadStatus; notes?: string }) => void; onRemove: () => void; onMake: (index: number) => Promise<void>;
}) {
  const [notes, setNotes] = useState(lead.notes ?? "");
  const [making, setMaking] = useState<number>();
  const mailto = `mailto:${lead.contact?.email ?? ""}?subject=${encodeURIComponent(lead.pitch.subject)}&body=${encodeURIComponent(lead.pitch.body)}`;
  const link = "inline-flex items-center gap-1 text-foreground underline decoration-foreground/30 underline-offset-[0.2em] hover:decoration-foreground";
  const heading = "text-[0.8125rem] font-semibold text-foreground";

  return (
    <div className="grid gap-x-10 gap-y-7 border-t border-border px-4 pb-6 pt-5 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-6">
        {lead.about && <p className="text-sm leading-relaxed text-foreground">{lead.about}</p>}
        <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted-foreground">Sponsors on</dt>
          <dd>{lead.channels.map((channel) => channelPlural[channel]).join(", ")}, {lead.sponsorCount} in your niche</dd>
          {lead.trackRecord.length > 0 && (
            <><dt className="text-muted-foreground">Track record</dt><dd className="space-y-1">{lead.trackRecord.map((line) => <p key={line}>{line}</p>)}</dd></>
          )}
          {lead.website && <><dt className="text-muted-foreground">Website</dt><dd><a href={lead.website} target="_blank" rel="noreferrer" className={link}>{lead.website.replace(/^https?:\/\//, "")}<ExternalLink size={12} aria-hidden="true" /></a></dd></>}
        </dl>

        <div>
          <h3 className={heading}>Proof: paid placements in your niche</h3>
          <ul className="mt-2 divide-y divide-border border-y border-border">
            {lead.evidence.slice(0, 5).map((post) => (
              <li key={post.url} className="py-2.5">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.8125rem]">
                  <span className={cn(chip, "border border-border text-muted-foreground")}>{channelLabels[post.channel]}</span>
                  <a href={post.url} target="_blank" rel="noreferrer" className="font-medium text-foreground hover:underline">
                    {post.channel === "instagram" ? `@${post.author}` : post.author}
                  </a>
                  {post.audience !== undefined && <span className="text-muted-foreground">{formatAudience(post.audience)} {post.channel === "youtube" ? "subscribers" : "followers"}</span>}
                  <span className={cn(chip, "bg-muted text-foreground")}>{signalLabels[post.signal] ?? post.signal}</span>
                  {post.peer && <span className={cn(chip, "bg-lamp/15 text-ochre")}>Similar to you</span>}
                </p>
                <p className="mt-1 line-clamp-2 text-[0.8125rem] leading-relaxed text-muted-foreground">{post.caption}</p>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h3 className={heading}>Reel ideas with {lead.name}</h3>
          <ol className="mt-2 divide-y divide-border border-y border-border">
            {lead.ideas.map((idea, index) => (
              <li key={idea.title} className="flex items-start gap-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-foreground">{idea.title}</p>
                  <p className="mt-0.5 text-[0.8125rem] italic text-muted-foreground">&ldquo;{idea.hook}&rdquo;</p>
                  <p className="mt-1 text-[0.8125rem] text-muted-foreground">{idea.integration}</p>
                </div>
                <Button variant="outline" disabled={making !== undefined} className="min-h-8 shrink-0 gap-1.5 px-3 text-[0.8125rem]"
                  onClick={() => { setMaking(index); void onMake(index).finally(() => setMaking(undefined)); }}>
                  {making === index ? <Loader2 size={13} className="animate-spin" aria-hidden="true" /> : <Clapperboard size={13} aria-hidden="true" />}Make video
                </Button>
              </li>
            ))}
          </ol>
        </div>
      </div>

      <div className="min-w-0 space-y-6">
        <div>
          <h3 className={heading}>Reach out</h3>
          <div className="mt-1.5 space-y-1.5 text-sm">
            {lead.contact?.email && (
              <p className="flex flex-wrap items-center gap-2"><span className="font-medium">{lead.contact.email}</span><CopyButton text={lead.contact.email} label="Copy email" /></p>
            )}
            {lead.contact?.url && (
              <p><a href={lead.contact.url} target="_blank" rel="noreferrer" className={link}>Partnerships page<ExternalLink size={12} aria-hidden="true" /></a></p>
            )}
            {lead.contact?.agencies?.length ? (
              <p><span className="text-muted-foreground">Agencies named in public sources: </span>{lead.contact.agencies.join(", ")}</p>
            ) : null}
            {!lead.contact?.email && !lead.contact?.url && !lead.contact?.agencies?.length && (
              <p className="text-muted-foreground">No public contact found. Brands often work through agencies: try their website, or DM {lead.instagram ? `@${lead.instagram}` : "them on Instagram"}.</p>
            )}
          </div>
          <div className="mt-3 rounded-md border border-border bg-card shadow-xs">
            <p className="border-b border-border px-3.5 py-2.5 text-sm"><span className="text-muted-foreground">Subject: </span>{lead.pitch.subject}</p>
            <p className="max-h-64 overflow-y-auto whitespace-pre-line px-3.5 py-3 text-sm leading-relaxed text-foreground">{lead.pitch.body}</p>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <a href={mailto} onClick={() => { if (lead.status === "new") onUpdate({ status: "contacted" }); }}
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-ink px-3 text-[0.8125rem] font-medium text-card transition-colors hover:bg-[#3a3128]">
              <Mail size={13} aria-hidden="true" />Open in email
            </a>
            <CopyButton text={`Subject: ${lead.pitch.subject}\n\n${lead.pitch.body}`} label="Copy pitch" />
          </div>
          <p className="mt-2 text-[0.75rem] text-muted-foreground">Opening the email marks the lead as contacted.</p>
        </div>

        <div>
          <label htmlFor={`notes-${lead.id}`} className={heading}>Notes</label>
          <textarea id={`notes-${lead.id}`} value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} maxLength={2000}
            onBlur={() => { if (notes.trim() !== (lead.notes ?? "")) onUpdate({ notes }); }}
            placeholder="Who you talked to, rates, next steps"
            className="mt-1.5 w-full resize-y rounded-md border border-input bg-card px-3 py-2 text-sm shadow-xs outline-none transition-[border-color,box-shadow] placeholder:text-muted-foreground/70 hover:border-[#c9bfad] focus:border-cobalt focus:shadow-[var(--shadow-xs),var(--shadow-focus)]" />
        </div>

        <div className="flex items-center justify-between text-[0.75rem] text-muted-foreground">
          <span>Found for @{lead.handle}{lead.provider === "mock" ? " (demo data)" : ""}</span>
          <button type="button" onClick={onRemove} className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 hover:bg-secondary hover:text-foreground">
            <Trash2 size={12} aria-hidden="true" />Remove lead
          </button>
        </div>
      </div>
    </div>
  );
}
