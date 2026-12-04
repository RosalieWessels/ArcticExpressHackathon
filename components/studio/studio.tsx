"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link2, X } from "lucide-react";
import { MotionConfig } from "motion/react";
import { api, json, mediaUrl, message } from "@/components/api";
import { ClipPicker } from "@/components/content/clip-picker";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { maxBrollClips, maxOverlayImageBytes } from "@/worker/caption-plan";
import { DirectionPanel, type DirectionInput } from "./direction-panel";
import { captureImageThumbnail, captureThumbnail, imageContentType, loadClipMeta, putWithProgress, roleOf, saveClipMeta, videoContentType, type ClipMeta, type Role } from "./media";
import { MediaBin, type PendingUpload } from "./media-bin";
import { takePrefill, type StudioPrefill } from "./prefill";
import { isActive, Monitor } from "./monitor";
import { PlaybackBar, usePlaybackUrl, usePlayer } from "./player";
import { PanelSection, SidePanel, sectionDomId, type SectionId } from "./side-panel";
import { SuggestionsPanel } from "./suggestions-panel";
import { Timeline, type TimelineClip, type TimelineLayer, type TimelineMarker } from "./timeline";
import { AudioTool, CaptionsTool } from "./tools";
import { TopBar } from "./top-bar";
import { versionNumber } from "./versions";
import type { CreativeProfile, EditTimeline, JobRecord, Project, SuggestionReport, VideoAsset } from "@/types";

type ProjectData = { project: Project; assets: VideoAsset[]; jobs: JobRecord[] };

/** Seconds drawn for a source clip whose length the browser could not read. */
const unknownClipSeconds = 3;
const words = (value: string) => value.replace(/-/g, " ").replace(/^./, (first) => first.toUpperCase());

/**
 * The editing studio: a top bar, the 9:16 preview, playback and the timeline, with one side panel that holds every tool
 * (media, AI edit, captions, audio, suggestions) as sections you expand. It talks only to the app's API, so it works the
 * same with the mock editor and with Firebase + Boat.
 */
export function Studio({ projectId, maxUploadBytes }: {
  projectId: string;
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
  const [revisionOf, setRevisionOf] = useState<string>();
  /** Set by Cancel in AI edit: start a new edit instead of revising the selected version. */
  const [freshEdit, setFreshEdit] = useState(false);
  const [submission, setSubmission] = useState<EditTimeline>();
  const submittingRef = useRef(false);
  const [libraryCount, setLibraryCount] = useState(0);
  const [useStyleLibrary, setUseStyleLibrary] = useState(true);
  const [prompt, setPrompt] = useState("");
  const [addingReference, setAddingReference] = useState(false);
  const [prefill, setPrefill] = useState<StudioPrefill>();
  const [picking, setPicking] = useState(false);
  const [openSections, setOpenSections] = useState<Set<SectionId>>(new Set(["ai"]));
  const sectionsChosen = useRef(false);
  const [trackId, setTrackId] = useState<string>();
  const [sourceTime, setSourceTime] = useState(0);
  const projectPath = `/api/projects/${encodeURIComponent(projectId)}`;
  const activeJob = data?.jobs.find(isActive);
  const hasActive = Boolean(activeJob);
  const editLocked = Boolean(submission || activeJob);
  const hasImports = data?.assets.some((asset) => asset.sourceUrl && !asset.ready && !asset.error) ?? false;
  const hasReferenceAnalysis = data?.assets.some((asset) => asset.referenceWork?.status === "working") ?? false;
  const metaRef = useRef(meta);
  const player = usePlayer();
  const [reports, setReports] = useState<Record<string, SuggestionReport>>({});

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
        if (next.jobs.some(isActive) || next.assets.some((asset) => (asset.sourceUrl && !asset.ready && !asset.error) || asset.referenceWork?.status === "working")) {
          timer = setTimeout(refresh, 1000);
        }
        else loadBilling();
      } catch (failure) {
        if (cancelled || refreshKey !== refreshSequence.current) return;
        setError(message(failure));
        if (hasActive || hasImports || hasReferenceAnalysis) timer = setTimeout(refresh, 2500);
      }
    }
    void refresh();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [projectPath, refreshKey, hasActive, hasImports, hasReferenceAnalysis, loadBilling]);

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
    if (!selectedId && data?.jobs.length) setSelectedId(activeJob?.id ?? data.jobs[0].id);
  }, [activeJob, data, selectedId]);

  // AI edit is always open to start with; Media too until there is footage.
  useEffect(() => {
    if (!data || sectionsChosen.current) return;
    sectionsChosen.current = true;
    const hasClips = data.assets.some((asset) => asset.ready && asset.kind === "footage" && roleOf(asset, metaRef.current) === "clip");
    if (!hasClips) setOpenSections((current) => new Set([...current, "media"]));
  }, [data]);

  function toggleSection(id: SectionId) {
    setOpenSections((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  /** Opens a section and scrolls the panel to it. */
  function reveal(id: SectionId) {
    setOpenSections((current) => (current.has(id) ? current : new Set([...current, id])));
    setTimeout(() => document.getElementById(sectionDomId(id))?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  }

  const selected = activeJob ?? data?.jobs.find((job) => job.id === selectedId);
  const selectedNumber = selected && data ? versionNumber(data.jobs, selected) : undefined;
  const result = selected?.event.status === "completed" ? selected.event.result : undefined;
  const completedId = result ? selected?.id : undefined;
  const playback = usePlaybackUrl(completedId);
  const ready = Boolean(completedId && playback.url);
  const { reset } = player;

  // A different version: start the playhead over.
  useEffect(() => reset(), [selected?.id, reset]);

  const footage = (data?.assets ?? [])
    .filter((asset) => asset.ready && asset.kind === "footage")
    .sort((first, second) => (second.createdAt ?? "").localeCompare(first.createdAt ?? ""));
  const orderedFootage = [...footage].reverse();
  const mainClips = orderedFootage.filter((asset) => roleOf(asset, meta) !== "broll");
  const draftTimeline: EditTimeline = {
    clipAssetIds: mainClips.map(({ id }) => id),
    brollAssetIds: orderedFootage.filter((asset) => roleOf(asset, meta) === "broll").map(({ id }) => id),
  };
  function timelineFor(version?: JobRecord): EditTimeline {
    if (version?.timeline) return version.timeline;
    const source = version?.sourceAssetId;
    return source ? {
      clipAssetIds: [source],
      brollAssetIds: draftTimeline.brollAssetIds.filter((id) => id !== source),
    } : draftTimeline;
  }
  const retry = selected?.event.status === "failed" ? selected : undefined;
  // AI edit revises the selected finished version unless the creator chose a new edit.
  const revisingId = revisionOf ?? (completedId && !freshEdit ? completedId : undefined);
  const editTimeline = timelineFor(revisingId ? data?.jobs.find((job) => job.id === revisingId) : retry);
  const patchUpload = (key: string, patch: Partial<PendingUpload>) =>
    setUploads((current) => current.map((upload) => (upload.key === key ? { ...upload, ...patch } : upload)));

  async function uploadOne(file: File, role: Role, key = crypto.randomUUID()) {
    const isImage = role === "image";
    const type = isImage ? imageContentType(file) : videoContentType(file);
    const limit = isImage ? maxOverlayImageBytes : maxUploadBytes;
    const base: PendingUpload = { key, name: file.name, role, progress: 0, status: "uploading", file };
    setUploads((current) => [...current.filter((upload) => upload.key !== key), base]);
    if (!type) return patchUpload(key, { status: "failed", error: isImage ? "Use JPEG, PNG or WebP." : "Use MP4, MOV or WebM." });
    if (file.size > limit) return patchUpload(key, { status: "failed", error: `Larger than ${Math.round(limit / 1024 ** 2)} MiB.` });

    const preview = isImage ? captureImageThumbnail(file) : captureThumbnail(file);
    try {
      const ticket = await api<{ asset: VideoAsset; uploadUrl: string; headers: Record<string, string> }>("/api/uploads", json({
        projectId, filename: file.name, contentType: type,
        ...(role === "image" || role === "reference" ? { kind: role } : { kind: "footage", role }),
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

  /** Starts an edit, or a revision of `revisingId` (the panel's choice, or a version the suggestions are fixing). */
  async function startEdit(input: DirectionInput, revise = revisingId) {
    if (!data || submittingRef.current || activeJob) return false;
    const timeline = revise ? timelineFor(data.jobs.find((job) => job.id === revise)) : editTimeline;
    submittingRef.current = true;
    player.ref.current?.pause();
    setSubmission(timeline);
    setError("");
    try {
      const job = await api<JobRecord>("/api/jobs", json({
        projectId,
        instructions: input.prompt.trim(),
        script: input.script,
        researchContext: input.researchContext,
        revisionOf: revise,
        timeline,
        useStyleLibrary,
      }));
      setData((current) => current && { ...current, jobs: [job, ...current.jobs.filter((entry) => entry.id !== job.id)] });
      setSelectedId(job.id);
      setRevisionOf(undefined);
      setFreshEdit(false);
      // On phones the panel is below the editor: scroll up so the live progress in the preview is in view.
      if (!window.matchMedia("(min-width: 1024px)").matches) window.scrollTo({ top: 0, behavior: "smooth" });
      refreshProject();
      loadBilling();
      return true;
    } catch (failure) {
      setError(message(failure));
      return false;
    } finally {
      submittingRef.current = false;
      setSubmission(undefined);
    }
  }

  function selectVersion(jobId: string) {
    if (editLocked) return;
    setSelectedId(jobId);
    setRevisionOf(undefined);
    setFreshEdit(false);
  }

  /** Revise the selected version: AI edit opens with the description focused. */
  function revise(instruction?: string) {
    if (!completedId) return;
    setRevisionOf(completedId);
    setFreshEdit(false);
    if (instruction) {
      const current = prompt.trim();
      setPrompt((current ? `${current.replace(/[.]?$/, ".")} ${instruction}.` : `${instruction}.`).slice(0, 3500));
    }
    reveal("ai");
    setTimeout(() => document.getElementById("studio-prompt")?.focus({ preventScroll: true }), 400);
  }

  const hasFootage = editTimeline.clipAssetIds.length > 0;
  const busyUploads = uploads.some((upload) => upload.status !== "failed");
  const revisingNumber = revisingId && data ? data.jobs.length - data.jobs.findIndex((job) => job.id === revisingId) : undefined;
  const blockedReason = !hasFootage ? "Add a talking-head clip first."
    : busyUploads ? "Wait for the uploads to finish."
    : hasImports || addingReference ? "Wait for the project reference to finish importing."
    : editTimeline.brollAssetIds.length > maxBrollClips ? `Use up to ${maxBrollClips} B-roll clips in an edit.`
    : undefined;

  // Before a version finishes (and during an edit) the timeline shows the source clips; after, the version's layers.
  const clipSeconds = (asset: VideoAsset) => meta[asset.id]?.duration ?? asset.durationSeconds ?? unknownClipSeconds;
  const sourceTimeline = submission ?? (activeJob ? timelineFor(activeJob) : editTimeline);
  const assetsById = new Map(footage.map((asset) => [asset.id, asset]));
  const timelineClips = sourceTimeline.clipAssetIds.flatMap((id): TimelineClip[] => {
    const asset = assetsById.get(id);
    if (!asset) return [];
    return [{
      id: asset.id,
      label: asset.filename,
      duration: meta[asset.id]?.duration ?? asset.durationSeconds,
      thumb: meta[asset.id]?.thumb,
    }];
  });
  const showSource = editLocked || !result;
  const sourceSeconds = sourceTimeline.clipAssetIds.reduce((total, id) => {
    const asset = assetsById.get(id);
    return total + (asset ? clipSeconds(asset) : unknownClipSeconds);
  }, 0);
  const duration = result
    ? (Number.isFinite(player.state.duration) ? player.state.duration : result.durationSeconds)
    : sourceSeconds;

  const layers: TimelineLayer[] = [];
  const cutaways = result?.captions?.broll?.cutaways ?? [];
  if (result && selected) {
    const plan = result.captions?.plan;
    if (plan) layers.push({ id: "captions", label: "Captions", detail: `${words(plan.captions)} · ${plan.treatment.replace(/-/g, " ")}` });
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
    ? (reports[selectedId]?.suggestions ?? []).flatMap((item) => (
      item.at === null ? [] : [{ id: `suggestion-${item.id}`, at: item.at, label: item.title }]
    ))
    : [];

  function selectTrack(id: string | undefined) {
    setTrackId(id);
    if (!id) return;
    if (id.startsWith("cutaway-")) {
      const cutaway = cutaways[Number(id.slice("cutaway-".length))];
      if (cutaway) player.seek(cutaway.start);
      return;
    }
    if (id === "captions") reveal("captions");
    else if (id === "audio" || id === "music") reveal("audio");
    else if (id !== "text") reveal("media");
  }

  const captionPlan = result?.captions?.plan;
  const afterEdit = "After your first edit";
  const clipCount = footage.filter((asset) => roleOf(asset, meta) === "clip").length;
  const brollCount = footage.length - clipCount;
  const mediaSummary = !clipCount ? "Add your footage" : `${clipCount} ${clipCount === 1 ? "clip" : "clips"}${brollCount ? `, ${brollCount} B-roll` : ""}`;
  const suggestionCount = selectedId ? reports[selectedId]?.suggestions.length : undefined;
  const suggestionsSummary = !result ? afterEdit : suggestionCount !== undefined ? `${suggestionCount} for version ${selectedNumber}` : `Review version ${selectedNumber}`;

  const exportName = data && selectedNumber
    ? `${data.project.title.replace(/[^\w-]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "video"}-v${selectedNumber}.mp4`
    : undefined;

  return (
    <MotionConfig reducedMotion="user">
    <div className="studio-root studio-dark -m-3 flex min-h-[calc(100dvh-6.25rem)] flex-col text-[var(--studio-text)] sm:-m-4 lg:h-dvh lg:min-h-0 lg:overflow-hidden">
      <TopBar
        title={data?.project.title}
        jobs={data?.jobs ?? []}
        selectedId={selected?.id}
        locked={editLocked}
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
        <div className="flex flex-1 flex-col gap-3 lg:min-h-0 lg:flex-row lg:items-stretch lg:px-3 lg:pb-3">
          <div className="flex min-w-0 flex-1 flex-col self-stretch lg:min-h-0">
            <section aria-label="Preview" className="lg:flex lg:min-h-0 lg:flex-1 lg:flex-col">
              <Monitor
                selected={selected}
                submitting={Boolean(submission)}
                version={selectedNumber}
                hasFootage={hasFootage}
                playback={playback}
                videoRef={player.ref}
                videoHandlers={player.handlers}
                playing={player.state.playing}
                onTogglePlay={player.toggle}
              />
              <PlaybackBar
                ready={ready && !editLocked}
                currentTime={player.state.currentTime}
                duration={duration}
                playing={player.state.playing}
                muted={player.state.muted}
                onToggle={player.toggle}
                onFullscreen={player.fullscreen}
                onToggleMute={() => player.setMuted(!player.state.muted)}
              />
            </section>

            <div inert={editLocked} className="mt-auto border-t border-[var(--studio-line)] bg-[var(--studio-panel)] shadow-card inert:opacity-60 lg:rounded-2xl lg:border">
              <Timeline
                videoUrl={!showSource && ready ? playback.url : undefined}
                duration={showSource ? sourceSeconds : duration}
                currentTime={showSource ? sourceTime : player.state.currentTime}
                playing={!showSource && player.state.playing}
                onSeek={showSource ? setSourceTime : player.seek}
                clips={timelineClips}
                cutaways={showSource ? [] : cutaways}
                layers={showSource ? [] : layers}
                markers={showSource ? [] : markers}
                onMarker={(marker) => {
                  player.seek(marker.at);
                  reveal("suggestions");
                }}
                muted={player.state.muted}
                onToggleMute={() => player.setMuted(!player.state.muted)}
                onAddMedia={() => reveal("media")}
                selectedId={trackId}
                onSelect={selectTrack}
              />
            </div>
          </div>

          <SidePanel inert={editLocked}>
            <PanelSection id="media" title="Media" summary={mediaSummary} open={openSections.has("media")} onToggle={toggleSection}>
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
                      <input required type="url" name="url" aria-label="Reference video link" placeholder="Paste a reel or TikTok link"
                        className="min-w-0 flex-1 bg-transparent py-1 text-sm text-ink focus:outline-none" />
                    </div>
                    <Button type="submit" variant="outline" disabled={addingReference} className="min-h-9 px-3">Add</Button>
                  </form>
                )}
              />
            </PanelSection>

            <PanelSection id="ai" title="AI edit" summary={revisingNumber ? `Revising version ${revisingNumber}` : "New edit"} open={openSections.has("ai")} onToggle={toggleSection}>
              <DirectionPanel
                revising={revisingNumber}
                styleName={styleName}
                credits={billing?.credits}
                editCost={billing?.editCost}
                blockedReason={blockedReason}
                submitting={editLocked}
                prompt={prompt}
                onPromptChange={setPrompt}
                initial={prefill}
                styleLibrary={{ count: libraryCount, enabled: useStyleLibrary, onToggle: setUseStyleLibrary }}
                onSubmit={startEdit}
                onCancelRevision={() => { setRevisionOf(undefined); setFreshEdit(true); }}
              />
            </PanelSection>

            <PanelSection id="captions" title="Captions" summary={captionPlan ? words(captionPlan.captions) : afterEdit} open={openSections.has("captions")} onToggle={toggleSection}>
              <CaptionsTool job={selected} version={selectedNumber} onRevise={revise} />
            </PanelSection>

            <PanelSection id="audio" title="Audio" summary={ready ? (player.state.muted ? "Muted" : `Preview ${Math.round(player.state.volume * 100)}%`) : afterEdit} open={openSections.has("audio")} onToggle={toggleSection}>
              <AudioTool
                ready={ready}
                muted={player.state.muted}
                volume={player.state.volume}
                onMute={player.setMuted}
                onVolume={player.setVolume}
                report={selectedId ? reports[selectedId] : undefined}
                job={result ? selected : undefined}
              />
            </PanelSection>

            {/* Stays mounted while collapsed, so suggestions being measured or read aloud keep going. */}
            <PanelSection id="suggestions" title="Suggestions" summary={suggestionsSummary} open={openSections.has("suggestions")} onToggle={toggleSection}>
              {selected && result ? (
                <SuggestionsPanel
                  jobId={selected.id}
                  version={selectedNumber ?? 1}
                  editCost={billing?.editCost}
                  report={reports[selected.id]}
                  onReport={(jobId, report) => setReports((current) => ({ ...current, [jobId]: report }))}
                  onSeek={player.seek}
                  onFix={(instructions) => startEdit({ prompt: instructions }, selected.id)}
                  onCharged={loadBilling}
                />
              ) : (
                <div className="grid justify-items-center gap-2 py-8 text-center">
                  <p className="text-[0.9375rem] font-semibold">No suggestions yet</p>
                  <p className="max-w-[17rem] text-[0.8125rem] leading-relaxed text-[var(--studio-muted)]">Suggestions review a finished version: what to fix, where, and how. Finish or choose a version first.</p>
                </div>
              )}
            </PanelSection>
          </SidePanel>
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
