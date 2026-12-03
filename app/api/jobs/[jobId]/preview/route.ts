import { requireUser } from "@/lib/firebase";
import { route } from "@/lib/http";
import { getEditPreview } from "@/lib/jobs";

export const GET = route(async (request: Request, context: RouteContext<"/api/jobs/[jobId]/preview">) =>
  Response.json(await getEditPreview(await requireUser(request), (await context.params).jobId), {
    headers: { "Cache-Control": "private, no-store" },
  }));
