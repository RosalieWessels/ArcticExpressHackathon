import { requireUser } from "@/lib/firebase";
import { route } from "@/lib/http";
import { refreshBoatJob } from "@/lib/jobs";
import { getProject } from "@/lib/projects";

export const GET = route(async (request: Request, context: RouteContext<"/api/projects/[projectId]">) => {
  const detail = await getProject(await requireUser(request), (await context.params).projectId);
  return Response.json({ ...detail, jobs: await Promise.all(detail.jobs.map(refreshBoatJob)) });
});
