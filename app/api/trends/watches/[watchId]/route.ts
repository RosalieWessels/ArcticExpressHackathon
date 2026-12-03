import { requireUser } from "@/lib/firebase";
import { body, route } from "@/lib/http";
import { deleteTrendWatch, setTrendWatchStatus } from "@/lib/keenable/trends";
import { id, updateTrendWatchInput } from "@/lib/schemas";

/** Pauses or resumes a watch. */
export const PATCH = route(async (request: Request, context: RouteContext<"/api/trends/watches/[watchId]">) => {
  const user = await requireUser(request);
  const watchId = id.parse((await context.params).watchId);
  const input = await body(request, updateTrendWatchInput);
  return Response.json(await setTrendWatchStatus(user, watchId, input.status));
});

/** Stops watching: deletes the Keenable monitor and the stored watch. */
export const DELETE = route(async (request: Request, context: RouteContext<"/api/trends/watches/[watchId]">) => {
  const user = await requireUser(request);
  await deleteTrendWatch(user, id.parse((await context.params).watchId));
  return Response.json({ deleted: true });
});
