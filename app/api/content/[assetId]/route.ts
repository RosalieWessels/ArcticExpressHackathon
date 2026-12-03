import { requireUser } from "@/lib/firebase";
import { body, route } from "@/lib/http";
import { setClipRole } from "@/lib/projects";
import { clipRoleInput } from "@/lib/schemas";

// Mark a clip as a main take or B-roll: `{"role":"clip"|"broll"}`.
export const PATCH = route(async (request: Request, context: RouteContext<"/api/content/[assetId]">) => {
  const user = await requireUser(request);
  const { role } = await body(request, clipRoleInput);
  return Response.json(await setClipRole(user, (await context.params).assetId, role));
});
