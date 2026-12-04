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

/**
 * Links to the app's own media route (memory storage) are signed with APP_BASE_URL, which may be a public
 * tunnel for Boat. The browser always talks to the app it's on, so it uses the path on the current origin;
 * that also keeps uploads working when the tunnel is down. Storage URLs on other paths (Firebase) are untouched.
 */
export function mediaUrl(signedUrl: string) {
  const url = new URL(signedUrl, window.location.origin);
  if (url.pathname.startsWith("/api/uploads/")) return url.pathname + url.search;
  return signedUrl;
}
