import { after } from "next/server";
import { requireUser } from "@/lib/firebase";
import { route } from "@/lib/http";
import { completeUpload } from "@/lib/jobs";
import { id } from "@/lib/schemas";

export const maxDuration = 300;

export const POST = route(async (request: Request, context: RouteContext<"/api/uploads/[assetId]/complete">) => {
  const user = await requireUser(request);
  const assetId = id.parse((await context.params).assetId);
  const result = await completeUpload(user, assetId, after);
  return Response.json(result, { status: result.job ? 202 : 200 });
});
