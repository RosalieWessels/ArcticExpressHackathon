import { requireUser } from "@/lib/firebase";
import { route } from "@/lib/http";
import { removeLibraryItem } from "@/lib/library";

export const DELETE = route(async (request: Request, context: RouteContext<"/api/library/[assetId]">) => {
  await removeLibraryItem(await requireUser(request), (await context.params).assetId);
  return new Response(null, { status: 204 });
});
