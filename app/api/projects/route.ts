import { requireUser } from "@/lib/firebase";
import { body, route } from "@/lib/http";
import { createProject, listProjects } from "@/lib/projects";
import { createProjectInput } from "@/lib/schemas";

export const GET = route(async (request: Request) =>
  Response.json(await listProjects(await requireUser(request))));

export const POST = route(async (request: Request) =>
  Response.json(await createProject(await requireUser(request), await body(request, createProjectInput)), { status: 201 }));
