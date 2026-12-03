import { requireUser } from "@/lib/firebase";
import { route } from "@/lib/http";
import { startProjectFromGap } from "@/lib/keenable/gaps";
import { id } from "@/lib/schemas";

/** Starts a studio project from a "post next" idea: `{ project, researchContext, starterPrompt }`. */
export const POST = route(async (request: Request, context: RouteContext<"/api/gaps/[analysisId]/ideas/[ideaId]/project">) => {
  const user = await requireUser(request);
  const params = await context.params;
  return Response.json(await startProjectFromGap(user, id.parse(params.analysisId), id.parse(params.ideaId)), { status: 201 });
});
