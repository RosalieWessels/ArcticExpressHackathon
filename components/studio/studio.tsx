"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link2, X } from "lucide-react";
import { MotionConfig } from "motion/react";
import { api, json, mediaUrl, message } from "@/components/api";
import { ClipPicker } from "@/components/content/clip-picker";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DirectionPanel, type DirectionInput } from "./direction-panel";
import { captureThumbnail, loadClipMeta, putWithProgress, roleOf, saveClipMeta, videoContentType, type ClipMeta, type Role } from "./media";
import { MediaBin, type PendingUpload } from "./media-bin";
import { takePrefill, type StudioPrefill } from "./prefill";
import { isActive, Monitor } from "./monitor";
import { PlaybackBar, usePlaybackUrl, usePlayer } from "./player";
import { RoastPanel } from "./roast-panel";
import { Timeline, type TimelineClip, type TimelineLayer, type TimelineMarker } from "./timeline";
import { ToolSheet } from "./tool-sheet";
import { Toolbar, toolTitles, type ToolId } from "./toolbar";
import { AudioTool, CaptionsTool } from "./tools";
import { TopBar } from "./top-bar";
import { versionNumber, VersionsPanel } from "./versions";
import type { CreativeProfile, JobRecord, Project, Roast, VideoAsset } from "@/types";

type ProjectData = { project: Project; assets: VideoAsset[]; jobs: JobRecord[] };

/** Seconds drawn for a source clip whose length the browser could not read. */
const unknownClipSeconds = 3;
const words = (value: string) => value.replace(/-/g, " ").replace(/^./, (first) => first.toUpperCase());

/**
 * The editing studio, laid out like a phone video editor: a top bar, the 9:16 preview, playback, the timeline and a
 * row of tools whose panels open in a sheet. It talks only to the app's API, so it works the same with the mock editor
 * and with Firebase + Boat.
 */
export function Studio({ projectId, singleClipEdits, maxUploadBytes }: {
  projectId: string;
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
  const [tool, setTool] = useState<ToolId>();
  const toolChosen = useRef(false);
  const [trackId, setTrackId] = useState<string>();
  const projectPath = `/api/projects/${encodeURIComponent(projectId)}`;
  const hasActive = data?.jobs.some(isActive) ?? false;
  const hasImports = data?.assets.some((asset) => asset.sourceUrl && !asset.ready && !asset.error) ?? false;
  const metaRef = useRef(meta);
  const player = usePlayer();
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

  // The first tool to open: Media until there is footage, then AI edit until there is a version, then none.
  useEffect(() => {
    if (!data || toolChosen.current) return;
    toolChosen.current = true;
    const hasClips = data.assets.some((asset) => asset.ready && asset.kind === "footage");
    setTool(!hasClips ? "media" : !data.jobs.length ? "ai" : undefined);
  }, [data]);

  // Escape closes the tool sheet, unless a menu or the library picker has it.
  useEffect(() => {
    if (!tool || picking) return;
    const close = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (event.target instanceof Element && event.target.closest("[role='menu'],[role='dialog']")) return;
      setTool(undefined);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [tool, picking]);

  const selected = data?.jobs.find((job) => job.id === selectedId);
  const selectedNumber = selected && data ? versionNumber(data.jobs, selected) : undefined;
  const result = selected?.event.status === "completed" ? selected.event.result : undefined;
  const completedId = result ? selected?.id : undefined;
  const playback = usePlaybackUrl(completedId);
  const ready = Boolean(completedId && playback.url);
  const { reset } = player;

  // A different version: start the playhead over.
  useEffect(() => reset(), [selectedId, reset]);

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
      const { asset } = await api<{ asset: VideoAsset }>(`/api/uploads/${ticket.asset.id}/complete`, { method: "POST" });
      rememberMeta(asset.id, { role });
      setUploads((current) => current.filter((upload) => upload.key !== key));
      setData((current) => current && {
        ...current,
        assets: [...current.assets.filter((entry) => entry.id !== asset.id), asset],
      });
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
      // Close the sheet so the live progress in the preview is in view.
      setTool(undefined);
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

  function openTool(next: ToolId) {
    setTool((current) => (current === next ? undefined : next));
  }

  function selectVersion(jobId: string) {
    setSelectedId(jobId);
    setChosenClipId(undefined);
  }

  /** Revise the selected version: AI edit opens with the description focused. */
  function revise(instruction?: string) {
    if (!completedId) return;
    setRevisionOf(completedId);
    setChosenClipId(undefined);
    if (instruction) {
      const current = prompt.trim();
      setPrompt((current ? `${current.replace(/[.]?$/, ".")} ${instruction}.` : `${instruction}.`).slice(0, 3500));
    }
    setTool("ai");
    setTimeout(() => document.getElementById("studio-prompt")?.focus(), 60);
  }

  const hasFootage = footage.length > 0;
  const busyUploads = uploads.some((upload) => upload.status !== "failed");
  const revisingNumber = revisionOf && data ? data.jobs.length - data.jobs.findIndex((job) => job.id === revisionOf) : undefined;
  const blockedReason = !hasFootage ? "Add at least one clip first."
    : busyUploads ? "Wait for the uploads to finish."
    : hasImports || addingReference ? "Wait for the project reference to finish importing."
    : undefined;

  // The timeline: source clips before a version exists, and the selected version's layers after.
  const clipSeconds = (asset: VideoAsset) => meta[asset.id]?.duration ?? asset.durationSeconds ?? unknownClipSeconds;
  const timelineClips: TimelineClip[] = [...footage].reverse().map((asset) => ({
    id: asset.id,
    label: asset.filename,
    duration: meta[asset.id]?.duration ?? asset.durationSeconds,
    thumb: meta[asset.id]?.thumb,
    kind: roleOf(asset, meta) === "broll" ? "broll" : "clip",
  }));
  const mainClips = footage.filter((asset) => roleOf(asset, meta) !== "broll");
  const sourceSeconds = (mainClips.length ? mainClips : footage).reduce((total, asset) => total + clipSeconds(asset), 0);
  const duration = result
    ? (Number.isFinite(player.state.duration) ? player.state.duration : result.durationSeconds)
    : sourceSeconds;

  const layers: TimelineLayer[] = [];
  if (result && selected) {
    const plan = result.captions?.plan;
    if (plan) layers.push({ id: "captions", label: "Captions", detail: `${words(plan.captions)} · ${plan.treatment.replace(/-/g, " ")}` });
    const cutaways = result.captions?.broll?.used;
    if (cutaways) layers.push({ id: "broll", label: "B-roll", detail: `${cutaways} ${cutaways === 1 ? "cutaway" : "cutaways"}` });
    layers.push({ id: "audio", label: "Original audio" });
    for (const overlay of selected.plan?.overlays ?? []) {
      layers.push({ id: "text", label: overlay.text, detail: words(overlay.style), start: overlay.start, end: overlay.end });
    }
    if (selected.plan?.audio?.musicAssetId) {
      const gain = selected.plan.audio.musicGainDb;
      layers.push({ id: "music", label: "Music", detail: gain !== undefined ? `${gain} dB` : undefined });
    }
  }
  const markers: TimelineMarker[] = result && selectedId
    ? (roasts[selectedId]?.roasts ?? []).flatMap((line, index) => (
      line.at === null ? [] : [{ id: `roast-${index}`, at: line.at, label: line.line }]
    ))
    : [];

  function selectTrack(id: string | undefined) {
    setTrackId(id);
    if (!id) return;
    if (id === "captions") setTool("captions");
    else if (id === "audio" || id === "music") setTool("audio");
    else if (id !== "text") setTool("media");
  }

  const exportName = data && selectedNumber
    ? `${data.project.title.replace(/[^\w-]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "video"}-v${selectedNumber}.mp4`
    : undefined;

  return (
    <MotionConfig reducedMotion="user">
    <div className="studio-root studio-dark -m-3 flex min-h-[calc(100dvh-6.25rem)] flex-col text-[var(--studio-text)] sm:-m-4 lg:h-dvh lg:min-h-0 lg:overflow-hidden">
      <TopBar
        title={data?.project.title}
        jobs={data?.jobs ?? []}
        selectedId={selectedId}
        onSelect={selectVersion}
        styleName={styleName}
        credits={billing?.credits}
        exportUrl={ready ? playback.url : undefined}
        exportName={exportName}
      />

      {error && (
        <div role="alert" className="mx-3 mb-1 flex items-start justify-between gap-3 self-center rounded-md border border-destructive/25 bg-[#fbf1ee] py-2.5 pl-3.5 pr-2 text-sm text-destructive shadow-xs sm:max-w-xl">
          <span>{error}</span>
          <button type="button" onClick={() => setError("")} aria-label="Dismiss" className="grid size-6 shrink-0 place-items-center rounded-sm text-destructive/70 hover:bg-destructive/10 hover:text-destructive"><X size={15} /></button>
        </div>
      )}

      {!data && !error && (
        <div className="flex flex-1 flex-col items-center gap-4 px-3 pt-2" aria-busy="true">
          <div className="grid aspect-[9/16] h-[min(52vh,34rem)] max-w-full place-items-center rounded-xl bg-[var(--studio-stage)] shadow-raised">
            <p className="text-[0.8125rem] text-white/60">Loading the studio…</p>
          </div>
          <Skeleton className="h-24 w-full max-w-3xl rounded-xl bg-[var(--studio-raised)]" />
        </div>
      )}

      {data && (
        <div className="flex flex-1 items-start gap-3 lg:min-h-0 lg:items-stretch lg:px-3 lg:pb-3">
          <div className="flex min-w-0 flex-1 flex-col self-stretch lg:min-h-0">
            <section aria-label="Preview" className="lg:flex lg:min-h-0 lg:flex-1 lg:flex-col">
              <Monitor
                selected={selected}
                version={selectedNumber}
                hasFootage={hasFootage}
                playback={playback}
                videoRef={player.ref}
                videoHandlers={player.handlers}
                playing={player.state.playing}
                onTogglePlay={player.toggle}
              />
              <PlaybackBar
                ready={ready}
                currentTime={player.state.currentTime}
                duration={duration}
                playing={player.state.playing}
                muted={player.state.muted}
                onToggle={player.toggle}
                onFullscreen={player.fullscreen}
                onToggleMute={() => player.setMuted(!player.state.muted)}
              />
            </section>

            <div className="mt-auto border-t border-[var(--studio-line)] bg-[var(--studio-panel)] shadow-card lg:rounded-t-2xl lg:border-x">
              <Timeline
                videoUrl={ready ? playback.url : undefined}
                duration={duration}
                currentTime={player.state.currentTime}
                playing={player.state.playing}
                onSeek={player.seek}
                clips={timelineClips}
                layers={layers}
                markers={markers}
                onMarker={(marker) => {
                  player.seek(marker.at);
                  setTool("roast");
                }}
                muted={player.state.muted}
                onToggleMute={() => player.setMuted(!player.state.muted)}
                onAddMedia={() => setTool("media")}
                selectedId={trackId}
                onSelect={selectTrack}
              />
            </div>
            {/* On phones the tools stay at the bottom of the screen while the page scrolls. */}
            <div className="sticky bottom-0 z-30 lg:static">
              <Toolbar active={tool} onOpen={openTool} onRevise={() => revise()} canRevise={Boolean(completedId)} />
            </div>
          </div>

          <ToolSheet title={tool ? toolTitles[tool] : undefined} open={Boolean(tool)} onClose={() => setTool(undefined)}>
            <div hidden={tool !== "media"}>
              <p className="-mt-1 mb-4 text-[0.8125rem] text-[var(--studio-muted)]">Footage, cutaways and style references.</p>
              <MediaBin
                assets={data.assets.filter((asset) => asset.kind !== "output" && (asset.ready || asset.sourceUrl))}
                meta={meta}
                uploads={uploads}
                maxUploadBytes={maxUploadBytes}
                onFiles={addFiles}
                onRetry={(upload) => void uploadOne(upload.file, upload.role, upload.key)}
                onMove={moveClip}
                onBrowseLibrary={() => setPicking(true)}
                referenceLink={(
                  <form className="mt-2 flex items-center gap-2" onSubmit={addReferenceLink}>
                    <div className="studio-field flex h-9 flex-1 items-center gap-2 pl-2.5 pr-1">
                      <Link2 size={14} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                      <input required type="url" name="url" aria-label="Reference video link" placeholder="Or paste a reel link"
                        className="min-w-0 flex-1 bg-transparent py-1 text-sm text-ink focus:outline-none" />
                    </div>
                    <Button type="submit" variant="outline" disabled={addingReference} className="min-h-9 px-3">Add</Button>
                  </form>
                )}
              />
            </div>

            <div hidden={tool !== "ai"}>
              {singleClipEdits && footage.length > 1 && (
                <label className="mb-4 grid gap-1.5 text-sm font-semibold">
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
                <p className="mb-4 truncate rounded-lg border border-[var(--studio-line)] bg-[var(--studio-raised)] px-3 py-2 text-[0.8125rem] text-[var(--studio-muted)]">Retrying {retryClip.filename}</p>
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

            <div hidden={tool !== "captions"}>
              <CaptionsTool job={selected} version={selectedNumber} onRevise={revise} />
            </div>

            <div hidden={tool !== "audio"}>
              <AudioTool
                ready={ready}
                muted={player.state.muted}
                volume={player.state.volume}
                onMute={player.setMuted}
                onVolume={player.setVolume}
                roast={selectedId ? roasts[selectedId] : undefined}
                job={result ? selected : undefined}
              />
            </div>

            {/* Stays mounted while other tools are open, so a roast being written or read aloud keeps going. */}
            <div hidden={tool !== "roast"}>
              {selected && result ? (
                <RoastPanel
                  jobId={selected.id}
                  version={selectedNumber ?? 1}
                  editCost={billing?.editCost}
                  roast={roasts[selected.id]}
                  onRoast={(jobId, roast) => setRoasts((current) => ({ ...current, [jobId]: roast }))}
                  onSeek={player.seek}
                  onFix={(instructions) => startEdit({ prompt: instructions }, selected.id)}
                  onCharged={loadBilling}
                />
              ) : (
                <div className="grid justify-items-center gap-2 py-8 text-center">
                  <p className="text-[0.9375rem] font-semibold">Nothing to roast yet</p>
                  <p className="max-w-[17rem] text-[0.8125rem] leading-relaxed text-[var(--studio-muted)]">Roast reviews a finished version, line by line, with a fix for each. Finish or choose a version first.</p>
                </div>
              )}
            </div>

            <div hidden={tool !== "versions"}>
              <VersionsPanel jobs={data.jobs} selectedId={selectedId} onSelect={selectVersion} />
            </div>
          </ToolSheet>
        </div>
      )}
      {picking && data && (
        <div className="studio-picker">
          <ClipPicker
            excludeObjectKeys={new Set(data.assets.map((asset) => asset.objectKey))}
            onAdd={addFromLibrary}
            onClose={() => setPicking(false)}
          />
        </div>
      )}
    </div>
    </MotionConfig>
  );
}
