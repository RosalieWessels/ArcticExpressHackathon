import { requireUser } from "@/lib/firebase";
import { body, route } from "@/lib/http";
import { refreshBoatJob } from "@/lib/jobs";
import { deleteProject, getProject, renameProject } from "@/lib/projects";
import { updateProjectInput } from "@/lib/schemas";

type Context = RouteContext<"/api/projects/[projectId]">;

export const GET = route(async (request: Request, context: Context) => {
  const detail = await getProject(await requireUser(request), (await context.params).projectId);
  return Response.json({ ...detail, jobs: await Promise.all(detail.jobs.map(refreshBoatJob)) });
});

export const PATCH = route(async (request: Request, context: Context) => {
  const { title } = await body(request, updateProjectInput);
  return Response.json(await renameProject(await requireUser(request), (await context.params).projectId, title));
});

export const DELETE = route(async (request: Request, context: Context) => {
  await deleteProject(await requireUser(request), (await context.params).projectId);
  return new Response(null, { status: 204 });
});
