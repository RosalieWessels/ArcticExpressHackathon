import { requireUser } from "@/lib/firebase";
import { route } from "@/lib/http";
import { getJobStatus } from "@/lib/jobs";

export const GET = route(async (request: Request, context: RouteContext<"/api/jobs/[jobId]">) =>
  Response.json(await getJobStatus(await requireUser(request), (await context.params).jobId)));
