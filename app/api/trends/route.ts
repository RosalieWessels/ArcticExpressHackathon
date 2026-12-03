import { requireUser } from "@/lib/firebase";
import { route } from "@/lib/http";
import { findBreakingNews } from "@/lib/keenable/trends";
import { niche, trendSourceList } from "@/lib/schemas";

/**
 * Instant search: fresh headlines for a niche. Uses the creator's saved sources, or `?sources=news,x`
 * (comma-separated) for this one search.
 */
export const GET = route(async (request: Request) => {
  const user = await requireUser(request);
  const params = new URL(request.url).searchParams;
  const value = niche.parse(params.get("niche") ?? "");
  const sources = params.get("sources") ? trendSourceList.parse(params.get("sources")!.split(",").map((source) => source.trim())) : undefined;
  return Response.json({ niche: value, items: await findBreakingNews(user, value, sources) });
});
