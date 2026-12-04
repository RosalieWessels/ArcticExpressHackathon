import { authMode } from "@/lib/config";
import type { User } from "@/types";

/*
 * Who is an Atelier admin. Kept free of store and Firebase imports so lib/creem/paywall.ts can use it
 * without pulling in the analytics code.
 */

const list = (name: string) =>
  (process.env[name] ?? "").split(",").map((entry) => entry.trim().toLowerCase()).filter(Boolean);

/** Listed by email in ADMIN_EMAILS or by Firebase UID in ADMIN_USER_IDS (comma-separated). */
export function listedAdmin(user: User) {
  const email = user.email?.toLowerCase();
  return (!!email && list("ADMIN_EMAILS").includes(email)) || list("ADMIN_USER_IDS").includes(user.id.toLowerCase());
}

/** A listed admin, or the one demo creator when AUTH_MODE=demo (local only). */
export function isAdmin(user: User) {
  return authMode() === "demo" || listedAdmin(user);
}
