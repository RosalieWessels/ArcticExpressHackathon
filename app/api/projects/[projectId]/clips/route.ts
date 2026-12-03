import { requireUser } from "@/lib/firebase";
import { body, route } from "@/lib/http";
import { addClipsToProject } from "@/lib/projects";
import { addClipsInput } from "@/lib/schemas";

// Add clips from the content library to this project: `{"assetIds":[…]}`. Returns the new project assets.
export const POST = route(async (request: Request, context: RouteContext<"/api/projects/[projectId]/clips">) => {
  const user = await requireUser(request);
  const { assetIds } = await body(request, addClipsInput);
  return Response.json(await addClipsToProject(user, (await context.params).projectId, assetIds), { status: 201 });
});
