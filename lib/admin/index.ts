import { authMode } from "@/lib/config";
import { requireUser } from "@/lib/firebase";
import { AppError } from "@/lib/http";
import { store } from "@/lib/projects/store";
import type { User } from "@/types";
import { buildAnalytics, type AnalyticsRange } from "./analytics";

export { analyticsRanges, type AdminAnalytics, type AnalyticsRange } from "./analytics";

const list = (name: string) =>
  (process.env[name] ?? "").split(",").map((entry) => entry.trim().toLowerCase()).filter(Boolean);

/**
 * Admins are listed by email in ADMIN_EMAILS (or by Firebase UID in ADMIN_USER_IDS), comma-separated.
 * In the local demo (AUTH_MODE=demo) everyone is the one demo creator, who is the admin.
 */
export function isAdmin(user: User) {
  if (authMode() === "demo") return true;
  const email = user.email?.toLowerCase();
  return (!!email && list("ADMIN_EMAILS").includes(email)) || list("ADMIN_USER_IDS").includes(user.id.toLowerCase());
}

export async function requireAdmin(request: Request) {
  const user = await requireUser(request);
  // 404 rather than 403, so the page does not advertise itself to other creators.
  if (!isAdmin(user)) throw new AppError(404, "Not found.");
  return user;
}

export async function getAdminAnalytics(range: AnalyticsRange) {
  return buildAnalytics(await store().adminSnapshot(), range);
}
