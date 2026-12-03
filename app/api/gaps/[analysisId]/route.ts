import { requireUser } from "@/lib/firebase";
import { route } from "@/lib/http";
import { getGapAnalysis } from "@/lib/keenable/gaps";
import { id } from "@/lib/schemas";

/** One content gap analysis. */
export const GET = route(async (request: Request, context: RouteContext<"/api/gaps/[analysisId]">) => {
  const user = await requireUser(request);
  return Response.json(await getGapAnalysis(user, id.parse((await context.params).analysisId)));
});
