"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ChevronLeft, X } from "lucide-react";
import { api, json, mediaUrl, message } from "@/components/api";
import { ClipPicker } from "@/components/content/clip-picker";
import { DirectionPanel, type DirectionInput } from "./direction-panel";
import { captureThumbnail, loadClipMeta, putWithProgress, roleOf, saveClipMeta, videoContentType, type ClipMeta, type Role } from "./media";
import { MediaBin, type PendingUpload } from "./media-bin";
import { takePrefill, type StudioPrefill } from "./prefill";
import { isActive, Monitor } from "./monitor";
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
      const broll = footage.filter((asset) => roleOf(asset, meta) === "broll").map((asset) => asset.filename);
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
    <div>
      <div className="overflow-hidden rounded-[20px] border border-border bg-card text-ink shadow-[0_40px_100px_-60px_rgb(29_25_21/0.45)]">
        {/* Top bar */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border px-5 py-3.5">
          <Link href="/projects" className="flex items-center gap-1 text-sm text-muted-foreground hover:text-ink">
            <ChevronLeft size={16} aria-hidden="true" />Projects
          </Link>
          <h1 className="font-display text-lg tracking-[-0.005em]">{data?.project.title ?? "Project"}</h1>
          {styleName && <span className="text-sm text-muted-foreground">{styleName} style</span>}
        </div>

        {error && (
          <div role="alert" className="flex items-start justify-between gap-3 border-b border-destructive/25 bg-destructive/[0.06] px-5 py-3 text-sm text-destructive">
            {error}
            <button type="button" onClick={() => setError("")} aria-label="Dismiss" className="text-destructive/70 hover:text-destructive"><X size={16} /></button>
          </div>
        )}

        {!data && !error && <p className="px-5 py-16 text-center text-muted-foreground">Loading the studio…</p>}

        {data && (
          <div className="grid lg:min-h-[46rem] lg:grid-cols-[19rem_minmax(0,1fr)_22rem]">
            <aside aria-label="Media" className="border-b border-border p-5 lg:border-b-0 lg:border-r">
              {autoEditCredits !== undefined && (
                <p className="mb-4 rounded-lg bg-lamp/15 px-3 py-2 text-xs leading-relaxed text-ochre">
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
              <form className="mt-3 flex items-center gap-1.5 rounded-full border border-input bg-white/70 py-1 pl-3.5 pr-1 focus-within:border-ink/40" onSubmit={addReferenceLink}>
                <input required type="url" name="url" aria-label="Reference video link" placeholder="Or paste a reel link"
                  className="min-w-0 flex-1 bg-transparent py-1 text-sm text-ink placeholder:text-ink/40 focus:outline-none" />
                <button type="submit" disabled={addingReference} className="rounded-full bg-ink/[0.08] px-3 py-1.5 text-xs font-semibold text-ink hover:bg-ink/15 disabled:opacity-50">Add</button>
              </form>
            </aside>

            <section aria-label="Preview" className="border-b border-border p-5 lg:border-b-0">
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

            <aside aria-label="Direction" className="p-5 lg:border-l lg:border-border">
              {singleClipEdits && footage.length > 1 && (
                <label className="mb-4 grid gap-1.5 text-sm font-medium">
                  Clip to edit
                  <select
                    value={sourceClip?.id ?? ""}
                    onChange={(event) => setChosenClipId(event.target.value)}
                    disabled={submitting}
                    className="min-w-0 rounded-xl border border-border bg-card px-3 py-2 text-sm"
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
                <p className="mb-4 truncate text-sm text-muted-foreground">Retrying {retryClip.filename}</p>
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
            </aside>
          </div>
        )}
      </div>
      {picking && data && (
        <ClipPicker
          excludeObjectKeys={new Set(data.assets.map((asset) => asset.objectKey))}
          onAdd={addFromLibrary}
          onClose={() => setPicking(false)}
        />
      )}
    </div>
  );
}
