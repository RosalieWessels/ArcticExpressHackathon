import { after } from "next/server";
import { stopBoatExecution } from "@/lib/editing/boat";
import { body, route } from "@/lib/http";
import { applyJobEvent } from "@/lib/jobs";
import { jobEventInput } from "@/lib/schemas";

export const POST = route(async (request: Request, context: RouteContext<"/api/jobs/[jobId]/callback">) => {
  const executionId = await applyJobEvent((await context.params).jobId, request.headers.get("authorization"), await body(request, jobEventInput));
  if (executionId) after(() => stopBoatExecution(executionId));
  return new Response(null, { status: 204 });
});
