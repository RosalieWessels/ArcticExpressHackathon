import { z } from "zod";
import { analyticsRanges, getAdminAnalytics, requireAdmin } from "@/lib/admin";
import { route } from "@/lib/http";

const rangeSchema = z.enum(analyticsRanges, { error: "range must be 7d, 30d, 90d or all." });

/** Platform-wide analytics for admins: videos made, success rate, revenue, credits and top creators. */
export const GET = route(async (request: Request) => {
  await requireAdmin(request);
  const range = rangeSchema.parse(new URL(request.url).searchParams.get("range") ?? "30d");
  return Response.json(await getAdminAnalytics(range), { headers: { "Cache-Control": "no-store" } });
});
