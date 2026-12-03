import { requireUser } from "@/lib/firebase";
import { route } from "@/lib/http";
import { getVideo } from "@/lib/jobs";

export const GET = route(async (request: Request, context: RouteContext<"/api/jobs/[jobId]/video">) =>
  Response.json(await getVideo(await requireUser(request), (await context.params).jobId)));
