import { after } from "next/server";
import { stopBoatExecution } from "@/lib/editing/boat";
import { body, route } from "@/lib/http";
import { applyReferenceEvent, referenceEventInput } from "@/lib/library/reference-work";
import { id } from "@/lib/schemas";

export const POST = route(async (request: Request, context: RouteContext<"/api/references/[assetId]/callback">) => {
  const assetId = id.parse((await context.params).assetId);
  const execution = await applyReferenceEvent(assetId, request.headers.get("authorization"), await body(request, referenceEventInput));
  if (execution) after(() => stopBoatExecution(execution));
  return new Response(null, { status: 204 });
});
