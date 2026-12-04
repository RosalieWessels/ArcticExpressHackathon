import { requireUser } from "@/lib/firebase";
import { AppError } from "@/lib/http";
import { store } from "@/lib/projects/store";
import { isAdmin } from "./access";
import { buildAnalytics, type AnalyticsRange } from "./analytics";

export { isAdmin, listedAdmin } from "./access";
export { analyticsRanges, type AdminAnalytics, type AnalyticsRange } from "./analytics";

export async function requireAdmin(request: Request) {
  const user = await requireUser(request);
  // 404 rather than 403, so the page does not advertise itself to other creators.
  if (!isAdmin(user)) throw new AppError(404, "Not found.");
  return user;
}

export async function getAdminAnalytics(range: AnalyticsRange) {
  return buildAnalytics(await store().adminSnapshot(), range);
}
