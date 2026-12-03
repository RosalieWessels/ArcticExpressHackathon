"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ChevronLeft, Link2, X } from "lucide-react";
import { MotionConfig } from "motion/react";
import { api, json, mediaUrl, message } from "@/components/api";
import { ClipPicker } from "@/components/content/clip-picker";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DirectionPanel, type DirectionInput } from "./direction-panel";
import { captureThumbnail, loadClipMeta, putWithProgress, roleOf, saveClipMeta, videoContentType, type ClipMeta, type Role } from "./media";
import { MediaBin, type PendingUpload } from "./media-bin";
import { takePrefill, type StudioPrefill } from "./prefill";
import { isActive, Monitor, PanelHeader } from "./monitor";
import { RoastPanel } from "./roast-panel";
import type { CreativeProfile, JobRecord, Project, Roast, VideoAsset } from "@/types";

type ProjectData = { project: Project; assets: VideoAsset[]; jobs: JobRecord[] };

/**
 * The editing studio: upload clips, B-roll and style references, describe the video, and review versions.
 * It talks only to the app's API, so it works the same with the mock editor and with Firebase + Boat.
 */
export function Studio({ projectId, autoEditCredits, singleClipEdits, maxUploadBytes }: {
  projectId: string;
  /** Set when this server starts an edit automatically after a footage upload. */
  autoEditCredits?: number;
  singleClipEdits: boolean;
  maxUploadBytes: number;
}) {
  const [data, setData] = useState<ProjectData>();
  const [refreshKey, setRefreshKey] = useState(0);
  const refreshSequence = useRef(0);
  const [error, setError] = useState("");
  const [billing, setBilling] = useState<{ credits: number; editCost: number }>();
  const [styleName, setStyleName] = useState<string>();
  const [meta, setMeta] = useState<Record<string, ClipMeta>>({});
  const [uploads, setUploads] = useState<PendingUpload[]>([]);
  const [selectedId, setSelectedId] = useState<string>();
  const [chosenClipId, setChosenClipId] = useState<string>();
  const [revisionOf, setRevisionOf] = useState<string>();
  const [submitting, setSubmitting] = useState(false);
  const [libraryCount, setLibraryCount] = useState(0);
  const [useStyleLibrary, setUseStyleLibrary] = useState(true);
  const [prompt, setPrompt] = useState("");
  const [addingReference, setAddingReference] = useState(false);
  const [prefill, setPrefill] = useState<StudioPrefill>();
  const [picking, setPicking] = useState(false);
  const projectPath = `/api/projects/${encodeURIComponent(projectId)}`;
  const hasActive = data?.jobs.some(isActive) ?? false;
  const hasImports = data?.assets.some((asset) => asset.sourceUrl && !asset.ready && !asset.error) ?? false;
  const metaRef = useRef(meta);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [roasts, setRoasts] = useState<Record<string, Roast>>({});

  function refreshProject() {
    setRefreshKey(++refreshSequence.current);
  }

  const rememberMeta = useCallback((assetId: string, entry: ClipMeta) => {
    const next = { ...metaRef.current, [assetId]: { ...metaRef.current[assetId], ...entry } };
    metaRef.current = next;
    setMeta(next);
    saveClipMeta(projectId, next);
  }, [projectId]);

  const loadBilling = useCallback(() => {
    api<{ credits: number; editCost: number }>("/api/billing").then(setBilling).catch(() => undefined);
  }, []);

  useEffect(() => {
    metaRef.current = loadClipMeta(projectId);
    setMeta(metaRef.current);
    // Only set when found: React's dev double-mount reads again after the brief was consumed.
    const found = takePrefill(projectId);
    if (found) {
      setPrefill(found);
      if (found.prompt) setPrompt(found.prompt);
    }
    loadBilling();
    api<VideoAsset[]>("/api/library").then((assets) => setLibraryCount(assets.filter((asset) => asset.ready).length)).catch(() => undefined);
  }, [projectId, loadBilling]);

  // Project data; polls while an edit is running, and refreshes the balance when one finishes.
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const next = await api<ProjectData>(projectPath);
        if (cancelled || refreshKey !== refreshSequence.current) return;
        setData(next);
        if (next.jobs.some(isActive) || next.assets.some((asset) => asset.sourceUrl && !asset.ready && !asset.error)) timer = setTimeout(refresh, 1000);
        else loadBilling();
      } catch (failure) {
        if (cancelled || refreshKey !== refreshSequence.current) return;
        setError(message(failure));
        if (hasActive || hasImports) timer = setTimeout(refresh, 2500);
      }
    }
    void refresh();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [projectPath, refreshKey, hasActive, hasImports, loadBilling]);

  // The project's style, by name.
  const profileId = data?.project.creativeProfileId;
  useEffect(() => {
    if (!profileId) return setStyleName(undefined);
    api<CreativeProfile[]>("/api/profiles")
      .then((profiles) => setStyleName(profiles.find((profile) => profile.id === profileId)?.name))
      .catch(() => undefined);
  }, [profileId]);

  // Select the newest version by default.
  useEffect(() => {
    if (!selectedId && data?.jobs.length) setSelectedId(data.jobs[0].id);
  }, [data, selectedId]);

  const selected = data?.jobs.find((job) => job.id === selectedId);
  const footage = (data?.assets ?? [])
    .filter((asset) => asset.ready && asset.kind === "footage")
    .sort((first, second) => (second.createdAt ?? "").localeCompare(first.createdAt ?? ""));
  const retryClip = selected?.event.status === "failed" && !revisionOf
    ? footage.find((asset) => asset.id === selected.sourceAssetId)
    : undefined;
  const originalClipId = data?.jobs.find((job) => job.id === revisionOf)?.sourceAssetId;
  const sourceClip = singleClipEdits
    ? footage.find((asset) => asset.id === chosenClipId)
      ?? retryClip
      ?? footage.find((asset) => asset.id === originalClipId)
      ?? footage.find((asset) => roleOf(asset, meta) !== "broll")
      ?? footage[0]
    : retryClip;
  const patchUpload = (key: string, patch: Partial<PendingUpload>) =>
    setUploads((current) => current.map((upload) => (upload.key === key ? { ...upload, ...patch } : upload)));

  async function uploadOne(file: File, role: Role, key = crypto.randomUUID()) {
    const type = videoContentType(file);
    const base: PendingUpload = { key, name: file.name, role, progress: 0, status: "uploading", file };
    setUploads((current) => [...current.filter((upload) => upload.key !== key), base]);
    if (!type) return patchUpload(key, { status: "failed", error: "Use MP4, MOV or WebM." });
    if (file.size > maxUploadBytes) return patchUpload(key, { status: "failed", error: `Larger than ${Math.round(maxUploadBytes / 1024 ** 2)} MB.` });

    const preview = captureThumbnail(file);
    try {
      const ticket = await api<{ asset: VideoAsset; uploadUrl: string; headers: Record<string, string> }>("/api/uploads", json({
        projectId, filename: file.name, contentType: type,
        ...(role === "reference" ? { kind: "reference" } : { kind: "footage", role }),
      }));
      await putWithProgress(mediaUrl(ticket.uploadUrl), ticket.headers, file, (progress) => patchUpload(key, { progress }));
      patchUpload(key, { status: "processing", progress: 1 });
      const { asset, job } = await api<{ asset: VideoAsset; job?: JobRecord }>(`/api/uploads/${ticket.asset.id}/complete`,
        role !== "reference" && autoEditCredits !== undefined
          ? json({ instructions: revisionOf ? undefined : prompt.trim(), useStyleLibrary })
          : { method: "POST" });
      rememberMeta(asset.id, { role });
      setUploads((current) => current.filter((upload) => upload.key !== key));
      setData((current) => current && {
        ...current,
        assets: [...current.assets.filter((entry) => entry.id !== asset.id), asset],
        jobs: job ? [job, ...current.jobs.filter((entry) => entry.id !== job.id)] : current.jobs,
      });
      if (job) {
        setSelectedId(job.id);
        setChosenClipId(undefined);
      }
      refreshProject();
      void preview.then((frame) => {
        const current = metaRef.current[asset.id];
        if (current) rememberMeta(asset.id, { ...current, ...frame });
      });
    } catch (failure) {
      patchUpload(key, { status: "failed", error: message(failure) });
    }
  }

  async function addFiles(files: File[], role: Role) {
    setError("");
    for (const file of files) await uploadOne(file, role);
  }

  // Remembered in this browser at once, and saved on the server so the content library and other projects see it.
  function moveClip(assetId: string, role: "clip" | "broll") {
    rememberMeta(assetId, { role });
    setData((current) => current && {
      ...current, assets: current.assets.map((asset) => (asset.id === assetId ? { ...asset, role } : asset)),
    });
    api<VideoAsset>(`/api/content/${encodeURIComponent(assetId)}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role }),
    }).catch((failure) => setError(message(failure)));
  }

  async function addFromLibrary(assetIds: string[]) {
    const added = await api<VideoAsset[]>(`${projectPath}/clips`, json({ assetIds }));
    setData((current) => current && { ...current, assets: [...current.assets, ...added] });
  }

  async function addReferenceLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const url = String(new FormData(form).get("url") ?? "").trim();
    setAddingReference(true);
    setError("");
    try {
      const asset = await api<VideoAsset>("/api/references", json({ projectId, url }));
      setData((current) => current && { ...current, assets: [...current.assets, asset] });
      refreshProject();
      form.reset();
    } catch (failure) {
      setError(message(failure));
    } finally {
      setAddingReference(false);
    }
  }

  /** Starts an edit, or a revision of `revisionOf` (the panel's choice, or a version the roast is fixing). */
  async function startEdit(input: DirectionInput, revise = revisionOf) {
    if (!data) return false;
    setSubmitting(true);
    setError("");
    try {
      const brollAssets = footage.filter((asset) => roleOf(asset, meta) === "broll");
      const broll = brollAssets.map((asset) => asset.filename);
      // A role chosen in this browser before roles were saved on the server: save it now, for the library too.
      for (const asset of brollAssets) if (asset.role !== "broll") moveClip(asset.id, "broll");
      const clips = footage.filter((asset) => roleOf(asset, meta) !== "broll").map((asset) => asset.filename);
      // The API has no B-roll field yet, so the roles travel in the brief.
      const roles = !sourceClip && broll.length
        ? `\n\nMain clips: ${clips.join(", ") || "none"}. B-roll: ${broll.join(", ")}. Use the B-roll as cutaways over the main clips.`
        : "";
      const job = await api<JobRecord>("/api/jobs", json({
        projectId,
        instructions: `${input.prompt.trim()}${roles}`.slice(0, 4000),
        script: input.script,
        researchContext: input.researchContext,
        revisionOf: revise,
        sourceAssetId: sourceClip?.id,
        brollAssetIds: brollAssets.filter((asset) => asset.id !== sourceClip?.id).map((asset) => asset.id),
        useStyleLibrary,
      }));
      setData((current) => current && { ...current, jobs: [job, ...current.jobs.filter((entry) => entry.id !== job.id)] });
      setSelectedId(job.id);
      setRevisionOf(undefined);
      refreshProject();
      loadBilling();
      return true;
    } catch (failure) {
      setError(message(failure));
      return false;
    } finally {
      setSubmitting(false);
    }
  }

  const hasFootage = footage.length > 0;
  const busyUploads = uploads.some((upload) => upload.status !== "failed");
  const revisingNumber = revisionOf && data ? data.jobs.length - data.jobs.findIndex((job) => job.id === revisionOf) : undefined;
  const blockedReason = !hasFootage ? "Add at least one clip first."
    : busyUploads ? "Wait for the uploads to finish."
    : hasImports || addingReference ? "Wait for the project reference to finish importing."
    : undefined;

  return (
    <MotionConfig reducedMotion="user">
    <div className="studio-root mx-auto flex max-w-[92rem] flex-col gap-3 text-ink">
      {/* Header bar: breadcrumb and project status */}
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-1 pt-1">
        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2">
          <Link href="/projects" className="flex shrink-0 items-center gap-1 rounded-md py-1 pr-1 text-sm text-muted-foreground transition-colors hover:text-ink">
            <ChevronLeft size={15} aria-hidden="true" className="sm:hidden" />Projects
          </Link>
          <span aria-hidden="true" className="hidden text-input sm:inline">/</span>
          <h1 className="truncate font-display text-[1.375rem] leading-tight">{data?.project.title ?? "Project"}</h1>
        </nav>
        <div className="flex items-center gap-2 text-[0.8125rem]">
          {styleName && (
            <span className="rounded-sm border border-border bg-card px-2 py-1 text-muted-foreground shadow-xs">{styleName} style</span>
          )}
          {billing && (
            <span className="flex items-center gap-1.5 rounded-sm border border-border bg-card px-2 py-1 text-muted-foreground shadow-xs">
              <span className="size-1.5 rounded-full bg-lamp" aria-hidden="true" />
              <span className="font-medium tabular-nums text-ochre">{billing.credits}</span> credits
            </span>
          )}
        </div>
      </header>

      {error && (
        <div role="alert" className="flex items-start justify-between gap-3 rounded-md border border-destructive/25 bg-[#fbf1ee] px-3.5 py-2.5 text-sm text-destructive">
          {error}
          <button type="button" onClick={() => setError("")} aria-label="Dismiss" className="grid size-6 shrink-0 place-items-center rounded-sm text-destructive/70 hover:bg-destructive/10 hover:text-destructive"><X size={15} /></button>
        </div>
      )}

      {!data && !error && (
        <div className="grid gap-3 lg:grid-cols-[18.5rem_minmax(0,1fr)_21.5rem]" aria-busy="true">
          <Skeleton className="hidden h-[32rem] rounded-lg lg:block" />
          <div className="surface grid h-[32rem] place-items-center">
            <p className="text-sm text-muted-foreground">Loading the studio…</p>
          </div>
          <Skeleton className="hidden h-[32rem] rounded-lg lg:block" />
        </div>
      )}

      {data && (
        <div className="grid items-stretch gap-3 lg:min-h-[calc(100dvh-7.5rem)] lg:grid-cols-[18.5rem_minmax(0,1fr)_21.5rem]">
          <aside aria-label="Media" className="surface flex min-w-0 flex-col">
            <PanelHeader title="Media" description="Footage, cutaways and style references." />
            <div className="flex flex-1 flex-col p-4">
              {autoEditCredits !== undefined && (
                <p className="mb-4 rounded-md border border-lamp/30 bg-lamp/10 px-3 py-2 text-[0.8125rem] leading-relaxed text-ochre">
                  Uploading a clip starts an edit ({autoEditCredits} credits). Add your references and direction before uploading the clip.
                </p>
              )}
              <MediaBin
                assets={data.assets.filter((asset) => asset.kind !== "output" && (asset.ready || asset.sourceUrl))}
                meta={meta}
                uploads={uploads}
                maxUploadBytes={maxUploadBytes}
                onFiles={addFiles}
                onRetry={(upload) => void uploadOne(upload.file, upload.role, upload.key)}
                onMove={moveClip}
                onBrowseLibrary={() => setPicking(true)}
              />
              <form className="mt-3 flex items-center gap-2" onSubmit={addReferenceLink}>
                <div className="studio-field flex h-9 flex-1 items-center gap-2 pl-2.5 pr-1">
                  <Link2 size={14} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                  <input required type="url" name="url" aria-label="Reference video link" placeholder="Or paste a reel link"
                    className="min-w-0 flex-1 bg-transparent py-1 text-sm text-ink focus:outline-none" />
                </div>
                <Button type="submit" variant="outline" disabled={addingReference} className="min-h-9 px-3">Add</Button>
              </form>
            </div>
          </aside>

          <section aria-label="Preview" className="surface flex min-w-0 flex-col">
            <Monitor
              jobs={data.jobs}
              selectedId={selectedId}
              hasFootage={hasFootage}
              onSelect={(jobId) => {
                setSelectedId(jobId);
                setChosenClipId(undefined);
              }}
              onRevise={(jobId) => {
                setRevisionOf(jobId);
                setChosenClipId(undefined);
                document.getElementById("studio-prompt")?.focus();
              }}
              videoRef={videoRef}
              roast={selected && (
                <RoastPanel
                  jobId={selected.id}
                  version={data.jobs.length - data.jobs.indexOf(selected)}
                  editCost={billing?.editCost}
                  roast={roasts[selected.id]}
                  onRoast={(jobId, roast) => setRoasts((current) => ({ ...current, [jobId]: roast }))}
                  onSeek={(seconds) => {
                    const video = videoRef.current;
                    if (!video) return;
                    video.pause();
                    video.currentTime = seconds;
                  }}
                  onFix={(instructions) => startEdit({ prompt: instructions }, selected.id)}
                  onCharged={loadBilling}
                />
              )}
            />
          </section>

          <aside aria-label="Direction" className="surface flex min-w-0 flex-col">
            <PanelHeader title="Direction" description="Describe the edit, then start it." />
            <div className="flex flex-1 flex-col p-4">
              {singleClipEdits && footage.length > 1 && (
                <label className="mb-4 grid gap-1.5 text-sm font-medium">
                  Clip to edit
                  <select
                    value={sourceClip?.id ?? ""}
                    onChange={(event) => setChosenClipId(event.target.value)}
                    disabled={submitting}
                    className="studio-field h-9 px-2.5 font-normal"
                  >
                    {footage.map((asset) => (
                      <option key={asset.id} value={asset.id}>
                        {asset.filename}{roleOf(asset, meta) === "broll" ? " (B-roll)" : ""}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {retryClip && (!singleClipEdits || footage.length === 1) && (
                <p className="mb-4 truncate rounded-md bg-muted px-3 py-2 text-[0.8125rem] text-muted-foreground">Retrying {retryClip.filename}</p>
              )}
              <DirectionPanel
                revising={revisingNumber}
                styleName={styleName}
                credits={billing?.credits}
                editCost={billing?.editCost}
                blockedReason={blockedReason}
                submitting={submitting}
                prompt={prompt}
                onPromptChange={setPrompt}
                initial={prefill}
                styleLibrary={{ count: libraryCount, enabled: useStyleLibrary, onToggle: setUseStyleLibrary }}
                onSubmit={startEdit}
                onCancelRevision={() => setRevisionOf(undefined)}
              />
            </div>
          </aside>
        </div>
      )}
      {picking && data && (
        <ClipPicker
          excludeObjectKeys={new Set(data.assets.map((asset) => asset.objectKey))}
          onAdd={addFromLibrary}
          onClose={() => setPicking(false)}
        />
      )}
    </div>
    </MotionConfig>
  );
}

