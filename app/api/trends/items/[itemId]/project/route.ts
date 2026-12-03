import { requireUser } from "@/lib/firebase";
import { route } from "@/lib/http";
import { startProjectFromTrend } from "@/lib/keenable/trends";
import { id } from "@/lib/schemas";

/** Starts a studio project from a headline: `{ project, researchContext, starterPrompt }`. */
export const POST = route(async (request: Request, context: RouteContext<"/api/trends/items/[itemId]/project">) => {
  const user = await requireUser(request);
  const itemId = id.parse((await context.params).itemId);
  return Response.json(await startProjectFromTrend(user, itemId), { status: 201 });
});
