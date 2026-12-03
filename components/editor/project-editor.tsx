"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { api, json, mediaUrl, message } from "@/components/api";
import { Button } from "@/components/ui/button";
import type { JobRecord, Project, ResearchContext, VideoAsset } from "@/types";

type ProjectData = { project: Project; assets: VideoAsset[]; jobs: JobRecord[] };
const isActive = ({ event }: JobRecord) => event.status !== "completed" && event.status !== "failed";
const isImporting = (asset: VideoAsset) => Boolean(asset.sourceUrl && !asset.ready && !asset.error);

export function ProjectEditor({ projectId, autoEditCredits, maxUploadBytes }: {
  projectId: string;
  autoEditCredits?: number;
  maxUploadBytes: number;
}) {
  const [data, setData] = useState<ProjectData>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [research, setResearch] = useState<ResearchContext>();
  const [preview, setPreview] = useState<{ url: string; jobId: string }>();
  const [revisionOf, setRevisionOf] = useState<string>();
  const [libraryCount, setLibraryCount] = useState<number>();
  const [uploadKind, setUploadKind] = useState<"footage" | "reference">("footage");
  const projectPath = `/api/projects/${encodeURIComponent(projectId)}`;
  const hasActive = (data?.jobs.some(isActive) || data?.assets.some(isImporting)) ?? false;

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const next = await api<ProjectData>(projectPath);
        if (cancelled) return;
        setData(next);
        if (next.jobs.some(isActive) || next.assets.some(isImporting)) timer = setTimeout(refresh, 1500);
      } catch (failure) {
        if (!cancelled) setError(message(failure));
      }
    }
    void refresh();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [projectPath, hasActive]);

  useEffect(() => {
    api<VideoAsset[]>("/api/library")
      .then((items) => setLibraryCount(Math.min(items.filter((item) => item.ready).length, 5)))
      .catch(() => setLibraryCount(0));
  }, []);

  async function action(work: () => Promise<void>) {
    setError("");
    setPending(true);
    try {
      await work();
    } catch (failure) {
      setError(message(failure));
    } finally {
      setPending(false);
    }
  }

  function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const file = fields.get("file");
    if (!(file instanceof File) || !file.size) return;
    void action(async () => {
      if (file.size > maxUploadBytes) throw new Error(`Uploads are limited to ${maxUploadBytes / (1024 * 1024)} MiB.`);
      const contentTypes: Record<string, string> = { mov: "video/quicktime", mp4: "video/mp4", webm: "video/webm" };
      const extension = file.name.split(".").at(-1)?.toLowerCase();
      const type = (extension && contentTypes[extension]) || file.type;
      const ticket = await api<{ asset: VideoAsset; uploadUrl: string; headers: Record<string, string> }>("/api/uploads", json({
        projectId, filename: file.name, contentType: type, kind: uploadKind,
      }));
      const response = await fetch(mediaUrl(ticket.uploadUrl), { method: "PUT", headers: ticket.headers, body: file });
      if (!response.ok) throw new Error("The video upload failed.");
      form.reset();
      try {
        const { asset, job } = await api<{ asset: VideoAsset; job?: JobRecord }>(`/api/uploads/${ticket.asset.id}/complete`, { method: "POST" });
        setData((current) => current && {
          ...current,
          assets: [...current.assets.filter((entry) => entry.id !== asset.id), asset],
          jobs: job ? [job, ...current.jobs.filter((entry) => entry.id !== job.id)] : current.jobs,
        });
      } catch (failure) {
        const latest = await api<ProjectData>(projectPath).catch(() => undefined);
        if (latest) setData(latest);
        throw new Error(`The file uploaded, but the portal could not finish processing it. ${message(failure)}`);
      }
    });
  }

  function addLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    void action(async () => {
      const asset = await api<VideoAsset>("/api/references", json({ projectId, url: String(fields.get("url")).trim() }));
      setData((current) => current && { ...current, assets: [...current.assets, asset] });
      form.reset();
    });
  }

  function findResearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void action(async () => {
      setResearch(await api<ResearchContext>("/api/research", json({ topic: fields.get("topic") })));
    });
  }

  function edit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void action(async () => {
      const job = await api<JobRecord>("/api/jobs", json({
        projectId, instructions: fields.get("instructions"), script: fields.get("script"),
        researchContext: research, revisionOf, useStyleLibrary: libraryCount ? fields.get("useStyleLibrary") === "on" : undefined,
      }));
      setData((current) => current && { ...current, jobs: [job, ...current.jobs.filter((entry) => entry.id !== job.id)] });
      setRevisionOf(undefined);
    });
  }

  return (
    <>
      <Link href="/dashboard" className="back-link">All projects</Link>
      <div className="page-head"><h1>{data?.project.title ?? "Project"}</h1></div>
      {error && <p className="error" role="alert">{error}</p>}
      {!data && !error && <p className="muted">Loading project…</p>}
      {data && <div className="studio-grid">
        <div className="panel-stack">
          <section className="panel">
            <h2>Source media</h2>
            <form className="form-stack" onSubmit={upload}>
              <label>Video file<input name="file" type="file" accept="video/mp4,video/webm,video/quicktime,.mov" required /></label>
              <label>Use as<select name="kind" value={uploadKind} onChange={(event) => setUploadKind(event.target.value === "reference" ? "reference" : "footage")}><option value="footage">Raw footage</option><option value="reference">Style reference</option></select></label>
              <Button variant="outline" disabled={pending}>
                {autoEditCredits !== undefined && uploadKind === "footage" ? `Upload and start edit (${autoEditCredits} credits)` : "Upload video"}
              </Button>
            </form>
            <form className="form-stack link-form" onSubmit={addLink}>
              <label>Or add a style reference from a link
                <input name="url" type="url" required maxLength={500} placeholder="https://www.instagram.com/reel/…" />
              </label>
              <small>Instagram, TikTok or YouTube. We download it as a reference for the edit&apos;s style.</small>
              <Button variant="outline" disabled={pending}>Add reference link</Button>
            </form>
            <ul className="item-list files">
              {data.assets.filter((asset) => asset.kind !== "output" && (asset.ready || asset.sourceUrl)).map((asset) => <li key={asset.id}>
                <span>
                  {asset.sourceUrl ? <a href={asset.sourceUrl} target="_blank" rel="noreferrer">{asset.filename}</a> : asset.filename}
                  {asset.error && <small className="file-error" role="status">{asset.error}</small>}
                </span>
                <small>{isImporting(asset) ? "Downloading…" : asset.error ? "Failed" : asset.kind === "reference" ? "Style reference" : "Footage"}</small>
              </li>)}
            </ul>
          </section>
          <section className="panel">
            <h2>Story research</h2>
            <form className="form-stack" onSubmit={findResearch}>
              <label>Topic<input name="topic" maxLength={300} required /></label>
              <Button variant="outline" disabled={pending}>Find sources</Button>
            </form>
            {research && <div className="research">
              <p>{research.summary}</p>
              <ul>{research.sources.map((source, index) =>
                <li key={`${source.url}-${index}`}>
                  <a href={source.url} target="_blank" rel="noreferrer">{source.title}</a>
                  {source.excerpt && <p className="muted">{source.excerpt}</p>}
                </li>,
              )}</ul>
              <Button variant="outline" onClick={() => setResearch(undefined)}>Remove from edit</Button>
            </div>}
          </section>
        </div>
        <div className="panel-stack">
          <section className="panel">
            <h2>{revisionOf ? "Revise this cut" : "Edit direction"}</h2>
            <form className="form-stack" onSubmit={edit}>
              <label>Editing instructions<textarea name="instructions" placeholder="What should this cut feel like?" rows={4} required maxLength={4000} /></label>
              <label>Script (optional)<textarea name="script" rows={3} maxLength={10000} /></label>
              {libraryCount ? <label className="check-row">
                <input type="checkbox" name="useStyleLibrary" defaultChecked />
                Match my style library ({libraryCount} saved {libraryCount === 1 ? "video" : "videos"})
              </label> : libraryCount === 0 && <small className="library-note">
                Tip: save reels you love to your <Link href="/library">style library</Link> and every edit will follow them.
              </small>}
              <div className="actions">
                <Button disabled={pending || !data.assets.some((asset) => asset.ready && asset.kind === "footage")}>{revisionOf ? "Queue revision" : "Start edit"}</Button>
                {revisionOf && <Button variant="outline" type="button" onClick={() => setRevisionOf(undefined)}>Cancel revision</Button>}
              </div>
            </form>
          </section>
          <section className="panel">
            <h2>Video versions</h2>
            {!data.jobs.length && <p className="muted">Finished edits and their progress appear here.</p>}
            <ul className="item-list versions">
              {data.jobs.map((job, index) => <li key={job.id}>
                <div className="version-title"><h3>Version {data.jobs.length - index}</h3><span className="status">{job.event.status}</span></div>
                {isActive(job) && <progress aria-label={`Version ${data.jobs.length - index} progress`} value={job.event.progress} max={100} />}
                {job.event.message && <p className="muted">{job.event.message}</p>}
                {job.event.status === "completed" && <div className="actions">
                  <Button variant="outline" disabled={pending} onClick={() => void action(async () => {
                    const result = await api<{ url: string }>(`/api/jobs/${job.id}/video`);
                    setPreview({ url: mediaUrl(result.url), jobId: job.id });
                  })}>Preview</Button>
                  <Button variant="outline" onClick={() => { setRevisionOf(job.id); document.querySelector<HTMLTextAreaElement>('textarea[name="instructions"]')?.focus(); }}>Revise</Button>
                </div>}
                {preview?.jobId === job.id && <video controls playsInline src={preview.url} aria-label={`Version ${data.jobs.length - index} preview`} />}
              </li>)}
            </ul>
          </section>
        </div>
      </div>}
    </>
  );
}
