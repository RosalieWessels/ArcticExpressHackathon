import { after } from "next/server";
import { requireUser } from "@/lib/firebase";
import { AppError, route } from "@/lib/http";
import { completeUpload } from "@/lib/jobs";
import { id, uploadCompletionInput } from "@/lib/schemas";

export const maxDuration = 300;

export const POST = route(async (request: Request, context: RouteContext<"/api/uploads/[assetId]/complete">) => {
  const user = await requireUser(request);
  const assetId = id.parse((await context.params).assetId);
  const payload = await request.text();
  let input: unknown;
  if (payload.trim()) {
    try { input = JSON.parse(payload); }
    catch { throw new AppError(400, "Expected a JSON request body."); }
  }
  const result = await completeUpload(user, assetId, after, uploadCompletionInput.optional().parse(input));
  return Response.json(result, { status: result.job ? 202 : 200 });
});
