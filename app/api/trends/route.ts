import { requireUser } from "@/lib/firebase";
import { route } from "@/lib/http";
import { findBreakingNews } from "@/lib/keenable/trends";
import { niche } from "@/lib/schemas";

/** Instant search: fresh headlines for a niche from the last 24 hours. No watch needed. */
export const GET = route(async (request: Request) => {
  const user = await requireUser(request);
  const value = niche.parse(new URL(request.url).searchParams.get("niche") ?? "");
  return Response.json({ niche: value, items: await findBreakingNews(user, value) });
});
