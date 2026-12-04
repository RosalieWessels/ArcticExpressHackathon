"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ExternalLink, Film, Link2, Loader2, Upload } from "lucide-react";
import { api, json, mediaUrl, message } from "@/components/api";
import { PageHeader, SectionHeader } from "@/components/home/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { VideoAsset } from "@/types";

const isImporting = (asset: VideoAsset) => !asset.ready && !asset.error && Boolean(asset.sourceUrl);
const isProcessing = (asset: VideoAsset) => isImporting(asset) || asset.referenceWork?.status === "working";
/** A file upload whose bytes never arrived (failed, or the tab closed mid-upload). It will not finish by itself. */
const isIncomplete = (asset: VideoAsset) => !asset.ready && !asset.error && !asset.sourceUrl;

export function StyleLibrary() {
  const [items, setItems] = useState<VideoAsset[]>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  /** The asset whose file this tab is uploading right now, so polling doesn't call it incomplete. */
  const [uploadingId, setUploadingId] = useState<string>();
  const importing = items?.some(isProcessing) ?? false;
  const reduce = useReducedMotion();

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const next = await api<VideoAsset[]>("/api/library");
        if (cancelled) return;
        setItems(next);
        if (next.some(isProcessing)) timer = setTimeout(refresh, 2500);
      } catch (failure) {
        if (!cancelled) setError(message(failure));
      }
    }
    void refresh();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [importing]);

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

  function addLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const url = String(new FormData(form).get("url")).trim();
    void action(async () => {
      const asset = await api<VideoAsset>("/api/library", json({ url }));
      setItems((current) => [asset, ...(current ?? [])]);
      form.reset();
    });
  }

  function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const file = new FormData(form).get("file");
    if (!(file instanceof File) || !file.size) return;
    void action(async () => {
      if (file.size > 2 * 1024 * 1024 * 1024) throw new Error("Videos can be up to 2 GB.");
      const contentType = file.type || (/\.mov$/i.test(file.name) ? "video/quicktime" : "video/mp4");
      const ticket = await api<{ asset: VideoAsset; uploadUrl: string; headers: Record<string, string> }>("/api/library/uploads", json({
        filename: file.name, contentType,
      }));
      setUploadingId(ticket.asset.id);
      try {
        const response = await fetch(mediaUrl(ticket.uploadUrl), { method: "PUT", headers: ticket.headers, body: file });
        if (!response.ok) {
          const detail = await response.json().then((body: { error?: unknown }) => body.error).catch(() => undefined);
          throw new Error(typeof detail === "string" ? `The video upload failed: ${detail}` : "The video upload failed.");
        }
      } catch (failure) {
        // Don't leave a placeholder that never becomes ready. Best effort: the error below matters more.
        await api<void>(`/api/library/${encodeURIComponent(ticket.asset.id)}`, { method: "DELETE" }).catch(() => undefined);
        throw failure instanceof TypeError ? new Error("The video upload failed. Check your connection and try again.") : failure;
      } finally {
        setUploadingId(undefined);
      }
      await api<VideoAsset>(`/api/library/${encodeURIComponent(ticket.asset.id)}`, { method: "POST" });
      setItems(await api<VideoAsset[]>("/api/library"));
      form.reset();
    });
  }

  function remove(asset: VideoAsset) {
    void action(async () => {
      await api<void>(`/api/library/${encodeURIComponent(asset.id)}`, { method: "DELETE" });
      setItems((current) => current?.filter((item) => item.id !== asset.id));
    });
  }

  function retry(asset: VideoAsset) {
    void action(async () => {
      const updated = await api<VideoAsset>(`/api/library/${encodeURIComponent(asset.id)}`, { method: "POST" });
      setItems((current) => current?.map((item) => item.id === updated.id ? updated : item));
    });
  }

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Style library" description="Save reels you love once. Every edit follows their style automatically." />
      {error && <p role="alert" className="error">{error}</p>}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22.5rem]">
        <section aria-labelledby="saved-styles-title" className="surface overflow-hidden">
          <div className="border-b border-border px-5 py-4 sm:px-6">
            <SectionHeader
              id="saved-styles-title"
              title="Your saved styles"
              description="Edits can use the style learned across your library, with a few visual examples."
              actions={items && items.length > 0 && <span className="text-[0.8125rem] tabular-nums text-muted-foreground">{items.length} saved</span>}
            />
          </div>
          {!items && !error && (
            <div>
              <p className="sr-only" role="status">Loading your library…</p>
              <div aria-hidden="true" className="divide-y divide-border">
                {[0, 1, 2].map((index) => (
                  <div key={index} className="flex items-center gap-3 px-5 py-3.5 sm:px-6">
                    <Skeleton className="size-9 shrink-0" />
                    <div className="flex-1 space-y-2"><Skeleton className="h-4 w-1/2" /><Skeleton className="h-3.5 w-1/4" /></div>
                  </div>
                ))}
              </div>
            </div>
          )}
          {items && !items.length && (
            <div className="flex flex-col items-center px-6 py-14 text-center">
              <span className="grid size-11 place-items-center rounded-md border border-border bg-[#f7f4ee] text-muted-foreground" aria-hidden="true"><Film size={20} /></span>
              <p className="mt-4 max-w-[40ch] text-sm text-muted-foreground">Nothing saved yet. Paste a link to a video whose editing you like.</p>
            </div>
          )}
          <ul className="divide-y divide-border">
            <AnimatePresence initial={false}>
              {items?.map((asset) => (
                <motion.li
                  key={asset.id}
                  initial={reduce ? false : { opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={reduce ? undefined : { opacity: 0, height: 0 }}
                  transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                  className="overflow-hidden"
                >
                  <div className="flex items-start gap-3 px-5 py-3.5 sm:px-6">
                    <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-md border border-border bg-[#f7f4ee] text-muted-foreground" aria-hidden="true">
                      {asset.sourceUrl ? <Link2 size={16} /> : <Film size={16} />}
                    </span>
                    <div className="min-w-0 flex-1">
                      {asset.sourceUrl ? (
                        <a href={asset.sourceUrl} target="_blank" rel="noreferrer"
                          className="group inline-flex max-w-full items-center gap-1.5 text-sm font-medium text-foreground underline-offset-[0.2em] hover:underline">
                          <span className="truncate">{asset.filename}</span>
                          <ExternalLink size={13} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                        </a>
                      ) : <p className="truncate text-sm font-medium">{asset.filename}</p>}
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <StatusChip asset={asset} uploading={asset.id === uploadingId} />
                      </div>
                      {asset.error && <small className="mt-1.5 block text-[0.8125rem] text-destructive" role="status">{asset.error}</small>}
                      {asset.ready && asset.referenceWork?.error && <small className="mt-1.5 block text-[0.8125rem] text-destructive" role="status">{asset.referenceWork.error}</small>}
                      {isIncomplete(asset) && asset.id !== uploadingId && <small className="mt-1.5 block text-[0.8125rem] text-destructive" role="status">This upload didn&rsquo;t finish. Remove it and upload the file again.</small>}
                    </div>
                    {asset.referenceWork?.status === "failed" && (
                      <button type="button" disabled={pending} onClick={() => retry(asset)}
                        className="h-8 shrink-0 rounded-md px-2 text-[0.8125rem] text-muted-foreground hover:text-ink">
                        Retry
                      </button>
                    )}
                    <button type="button" disabled={pending} onClick={() => remove(asset)}
                      aria-label={`Remove ${asset.filename}`}
                      className="h-8 shrink-0 rounded-md px-2.5 text-[0.8125rem] font-medium text-muted-foreground transition-colors hover:bg-destructive/[0.07] hover:text-destructive disabled:cursor-not-allowed disabled:opacity-45">
                      Remove
                    </button>
                  </div>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        </section>
        <section aria-labelledby="add-style-title" className="surface p-5 sm:p-6 lg:sticky lg:top-6">
          <SectionHeader id="add-style-title" title="Add a style" description="From a link, or a video file you already have." />
          <form onSubmit={addLink} className="form-stack mt-5">
            <label>Link to a reel or video
              <input name="url" type="url" required maxLength={500} placeholder="https://www.instagram.com/reel/…" />
            </label>
            <small>Instagram, TikTok or YouTube.</small>
            <Button disabled={pending} className="w-full">
              {pending && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}Save to my library
            </Button>
          </form>
          <div className="my-5 h-px bg-border" aria-hidden="true" />
          <form onSubmit={upload} className="grid gap-3">
            <label className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-[#cfc6b5] bg-[#faf8f4] px-4 py-5 text-center transition-colors hover:border-foreground/35">
              <span className="grid size-9 place-items-center rounded-md border border-border bg-card text-muted-foreground shadow-xs" aria-hidden="true"><Upload size={16} /></span>
              <span className="text-sm font-medium">Or upload a video file</span>
              <span className="text-[0.8125rem] font-normal text-muted-foreground">MP4, WebM or MOV, up to 2 GB</span>
              <input name="file" type="file" accept="video/mp4,video/webm,video/quicktime,.mov" required className="mt-1 w-full max-w-full cursor-pointer rounded-md border border-input bg-card p-1 text-[0.8125rem] text-muted-foreground shadow-xs file:mr-2.5 file:cursor-pointer file:rounded-sm file:border file:border-border file:bg-secondary file:px-2.5 file:py-1 file:text-[0.8125rem] file:font-medium file:text-foreground hover:border-[#c9bfad] focus-visible:border-cobalt focus-visible:shadow-[var(--shadow-xs),var(--shadow-focus)] focus-visible:outline-none" />
            </label>
            <Button variant="outline" disabled={pending} className="w-full">Upload to my library</Button>
          </form>
        </section>
      </div>
    </div>
  );
}

function StatusChip({ asset, uploading }: { asset: VideoAsset; uploading: boolean }) {
  const state = isProcessing(asset) || uploading ? "importing" : asset.error || asset.referenceWork?.status === "failed" || isIncomplete(asset) ? "failed" : "saved";
  const label = state === "importing" ? (uploading ? "Uploading…" : asset.ready ? "Analyzing…" : "Importing…")
    : state === "failed" ? (isIncomplete(asset) ? "Incomplete" : asset.ready ? "Analysis failed" : "Failed")
    : asset.referenceStyle ? "Style analyzed" : "Saved";
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-sm px-1.5 py-0.5 text-[0.75rem] font-medium",
      state === "importing" ? "bg-lamp/15 text-ochre" : state === "failed" ? "bg-destructive/10 text-destructive" : "bg-aurora/12 text-aurora")}>
      <span className={cn("size-1.5 rounded-full", state === "importing" ? "animate-pulse bg-lamp" : state === "failed" ? "bg-destructive" : "bg-aurora")} aria-hidden="true" />
      {label}
    </span>
  );
}
