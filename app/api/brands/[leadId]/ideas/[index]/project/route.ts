import { z } from "zod";
import { requireUser } from "@/lib/firebase";
import { route } from "@/lib/http";
import { startProjectFromBrandIdea } from "@/lib/keenable/brands";
import { id } from "@/lib/schemas";

/** Starts a studio project from one of a lead's reel ideas: `{ project, researchContext, starterPrompt }`. */
export const POST = route(async (request: Request, context: RouteContext<"/api/brands/[leadId]/ideas/[index]/project">) => {
  const user = await requireUser(request);
  const params = await context.params;
  const index = z.coerce.number().int().min(0).max(5).parse(params.index);
  return Response.json(await startProjectFromBrandIdea(user, id.parse(params.leadId), index), { status: 201 });
});
