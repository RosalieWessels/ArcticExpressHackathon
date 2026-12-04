import { requireUser } from "@/lib/firebase";
import { body, route } from "@/lib/http";
import { refreshBoatJob } from "@/lib/jobs";
import { refreshReferenceWork } from "@/lib/library/reference-work";
import { deleteProject, getProject, renameProject } from "@/lib/projects";
import { updateProjectInput } from "@/lib/schemas";

type Context = RouteContext<"/api/projects/[projectId]">;
export const maxDuration = 120;

export const GET = route(async (request: Request, context: Context) => {
  const user = await requireUser(request);
  const detail = await getProject(user, (await context.params).projectId);
  const [assets, jobs] = await Promise.all([
    refreshReferenceWork(user, detail.assets),
    Promise.all(detail.jobs.map(refreshBoatJob)),
  ]);
  return Response.json({ ...detail, assets, jobs });
});

export const PATCH = route(async (request: Request, context: Context) => {
  const { title } = await body(request, updateProjectInput);
  return Response.json(await renameProject(await requireUser(request), (await context.params).projectId, title));
});

export const DELETE = route(async (request: Request, context: Context) => {
  await deleteProject(await requireUser(request), (await context.params).projectId);
  return new Response(null, { status: 204 });
});
