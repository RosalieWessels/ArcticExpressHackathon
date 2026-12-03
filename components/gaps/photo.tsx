"use client";

import { useEffect, useState, type ReactNode } from "react";

/** Instagram CDN photos expire or refuse to load; every one we tried is remembered so a broken one never flashes again. */
const known = new Map<string, "loaded" | "failed">();

function preload(url: string) {
  return new Promise<"loaded" | "failed">((resolve) => {
    const image = new Image();
    image.referrerPolicy = "no-referrer";
    image.onload = () => resolve("loaded");
    image.onerror = () => resolve("failed");
    image.src = url;
  });
}

/**
 * Which of these photo URLs have loaded (or failed), for SVG `<image>`s, which can't fall back by themselves:
 * the graph only draws a photo once it has loaded, so it fades in and a broken one never shows.
 */
export function useImageStatus(urls: (string | undefined)[]) {
  const [, setVersion] = useState(0);
  const list = [...new Set(urls.filter((url): url is string => Boolean(url)))];
  const signature = list.join("\n");

  useEffect(() => {
    let cancelled = false;
    for (const url of signature ? signature.split("\n") : []) {
      if (known.has(url)) continue;
      void preload(url).then((status) => {
        known.set(url, status);
        if (!cancelled) setVersion((value) => value + 1);
      });
    }
    return () => { cancelled = true; };
  }, [signature]);

  return {
    loaded: (url?: string) => Boolean(url && known.get(url) === "loaded"),
    fail: (url?: string) => {
      if (!url || known.get(url) === "failed") return;
      known.set(url, "failed");
      setVersion((value) => value + 1);
    },
  };
}

/**
 * An `<img>` for an Instagram CDN photo that fades in over `fallback` once loaded, and leaves `fallback` alone when there is
 * none or it fails. Put it in a box with `position: relative; overflow: hidden`.
 */
export function Photo({ src, className, fallback }: { src?: string; className?: string; fallback: ReactNode }) {
  const [failed, setFailed] = useState(() => Boolean(src && known.get(src) === "failed"));
  const [loaded, setLoaded] = useState(() => Boolean(src && known.get(src) === "loaded"));
  const [shownSrc, setShownSrc] = useState(src);
  if (shownSrc !== src) {
    // A new URL (photos arrive after the analysis): start over.
    setShownSrc(src);
    setFailed(Boolean(src && known.get(src) === "failed"));
    setLoaded(Boolean(src && known.get(src) === "loaded"));
  }
  if (!src || failed) return <>{fallback}</>;
  return (
    <>
      {!loaded && fallback}
      <img src={src} alt="" referrerPolicy="no-referrer" loading="lazy" decoding="async"
        className={`gaps-photo${loaded ? " is-loaded" : ""}${className ? ` ${className}` : ""}`}
        onLoad={() => { known.set(src, "loaded"); setLoaded(true); }}
        onError={() => { known.set(src, "failed"); setFailed(true); }} />
    </>
  );
}
