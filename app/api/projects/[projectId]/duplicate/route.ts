import { requireUser } from "@/lib/firebase";
import { route } from "@/lib/http";
import { duplicateProject } from "@/lib/projects";

export const POST = route(async (request: Request, context: RouteContext<"/api/projects/[projectId]/duplicate">) =>
  Response.json(await duplicateProject(await requireUser(request), (await context.params).projectId), { status: 201 }));
