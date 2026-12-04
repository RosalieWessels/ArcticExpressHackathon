import { requireUser } from "@/lib/firebase";
import { route } from "@/lib/http";
import { analyzeLibraryItem, removeLibraryItem } from "@/lib/library";

export const maxDuration = 120;

export const POST = route(async (request: Request, context: RouteContext<"/api/library/[assetId]">) =>
  Response.json(await analyzeLibraryItem(await requireUser(request), (await context.params).assetId)));

export const DELETE = route(async (request: Request, context: RouteContext<"/api/library/[assetId]">) => {
  await removeLibraryItem(await requireUser(request), (await context.params).assetId);
  return new Response(null, { status: 204 });
});
