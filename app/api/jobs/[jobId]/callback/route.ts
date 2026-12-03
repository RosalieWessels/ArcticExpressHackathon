import { body, route } from "@/lib/http";
import { applyJobEvent } from "@/lib/jobs";
import { jobEventInput } from "@/lib/schemas";

export const POST = route(async (request: Request, context: RouteContext<"/api/jobs/[jobId]/callback">) => {
  await applyJobEvent((await context.params).jobId, request.headers.get("authorization"), await body(request, jobEventInput));
  return new Response(null, { status: 204 });
});
