import { requireUser } from "@/lib/firebase";
import { route } from "@/lib/http";
import { addGapImages } from "@/lib/keenable/gaps";
import { id } from "@/lib/schemas";

export const maxDuration = 60;

/** Fills in the creator's and similar creators' photos and reel thumbnails, then returns the analysis as saved. */
export const POST = route(async (request: Request, context: RouteContext<"/api/gaps/[analysisId]/images">) => {
  const user = await requireUser(request);
  return Response.json(await addGapImages(user, id.parse((await context.params).analysisId)));
});
