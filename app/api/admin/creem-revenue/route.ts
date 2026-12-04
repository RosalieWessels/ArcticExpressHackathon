import { z } from "zod";
import { analyticsRanges, requireAdmin } from "@/lib/admin";
import { rangeStart } from "@/lib/admin/analytics";
import { getCreemRevenue } from "@/lib/creem/revenue";
import { route } from "@/lib/http";

const rangeSchema = z.enum(analyticsRanges, { error: "range must be 7d, 30d, 90d or all." });

/** Revenue as Creem reports it, for the admin page to compare with the revenue the app recorded. Admin only. */
export const GET = route(async (request: Request) => {
  await requireAdmin(request);
  const range = rangeSchema.parse(new URL(request.url).searchParams.get("range") ?? "30d");
  return Response.json(await getCreemRevenue(rangeStart(range)), { headers: { "Cache-Control": "no-store" } });
});
