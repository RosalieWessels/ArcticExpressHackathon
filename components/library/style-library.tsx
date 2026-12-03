"use client";

import { useEffect, useState, type FormEvent } from "react";
import { api, json, mediaUrl, message } from "@/components/api";
import { Button } from "@/components/ui/button";
import type { VideoAsset } from "@/types";

const isImporting = (asset: VideoAsset) => !asset.ready && !asset.error;
const perEdit = 5;

export function StyleLibrary() {
  const [items, setItems] = useState<VideoAsset[]>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const importing = items?.some(isImporting) ?? false;

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const next = await api<VideoAsset[]>("/api/library");
        if (cancelled) return;
        setItems(next);
        if (next.some(isImporting)) timer = setTimeout(refresh, 1500);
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
      const ticket = await api<{ uploadUrl: string; headers: Record<string, string> }>("/api/library/uploads", json({
        filename: file.name, contentType,
      }));
      const response = await fetch(mediaUrl(ticket.uploadUrl), { method: "PUT", headers: ticket.headers, body: file });
      if (!response.ok) throw new Error("The video upload failed.");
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

  const ready = items?.filter((asset) => asset.ready) ?? [];

  return (
    <>
      <div className="page-head">
        <h1>Style library</h1>
        <p className="muted">Save reels you love once. Every edit follows their style automatically.</p>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="studio-grid">
        <section className="panel">
          <h2>Your saved styles</h2>
          {!items && !error && <p className="muted">Loading your library…</p>}
          {items && !items.length && <p className="muted">Nothing saved yet. Paste a link to a video whose editing you like.</p>}
          {ready.length > perEdit && <p className="muted">Edits use your {perEdit} newest saved videos.</p>}
          <ul className="item-list files library-list">
            {items?.map((asset) => <li key={asset.id}>
              <span>
                {asset.sourceUrl ? <a href={asset.sourceUrl} target="_blank" rel="noreferrer">{asset.filename}</a> : asset.filename}
                {asset.error && <small className="file-error" role="status">{asset.error}</small>}
              </span>
              <span className="library-actions">
                <small>{isImporting(asset) ? "Downloading…" : asset.error ? "Failed" : "Saved"}</small>
                <button type="button" className="back-link" disabled={pending} onClick={() => remove(asset)}
                  aria-label={`Remove ${asset.filename}`}>Remove</button>
              </span>
            </li>)}
          </ul>
        </section>
        <section className="panel">
          <h2>Add a style</h2>
          <form onSubmit={addLink} className="form-stack">
            <label>Link to a reel or video
              <input name="url" type="url" required maxLength={500} placeholder="https://www.instagram.com/reel/…" />
            </label>
            <small>Instagram, TikTok or YouTube.</small>
            <Button disabled={pending}>Save to my library</Button>
          </form>
          <form onSubmit={upload} className="form-stack link-form">
            <label>Or upload a video file
              <input name="file" type="file" accept="video/mp4,video/webm,video/quicktime,.mov" required />
            </label>
            <Button variant="outline" disabled={pending}>Upload to my library</Button>
          </form>
        </section>
      </div>
    </>
  );
}
