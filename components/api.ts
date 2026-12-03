import { idToken } from "@/lib/firebase/client";

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const token = await idToken();
  const headers = new Headers(init?.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(path, { cache: "no-store", ...init, headers });
  if (response.status === 204) return undefined as T;
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "The request failed.");
  return payload;
}

export function json(body: unknown): RequestInit {
  return { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
}

export function message(error: unknown) {
  return error instanceof Error ? error.message : "The request failed.";
}

export function mediaUrl(signedUrl: string) {
  const url = new URL(signedUrl);
  const loopback = ["localhost", "127.0.0.1", "[::1]"];
  if (url.pathname.startsWith("/api/uploads/") && loopback.includes(url.hostname) &&
      loopback.includes(window.location.hostname) && url.port === window.location.port) {
    return url.pathname + url.search;
  }
  return signedUrl;
}
