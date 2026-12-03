import { requireUser } from "@/lib/firebase";
import { route } from "@/lib/http";
import { getProject } from "@/lib/projects";

export const GET = route(async (request: Request, context: RouteContext<"/api/projects/[projectId]">) =>
  Response.json(await getProject(await requireUser(request), (await context.params).projectId)));
