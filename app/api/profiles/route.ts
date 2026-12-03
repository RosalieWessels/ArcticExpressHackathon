import { requireUser } from "@/lib/firebase";
import { body, route } from "@/lib/http";
import { createCreatorProfile, listCreatorProfiles } from "@/lib/projects";
import { createProfileInput } from "@/lib/schemas";

export const GET = route(async (request: Request) =>
  Response.json(await listCreatorProfiles(await requireUser(request))));

export const POST = route(async (request: Request) =>
  Response.json(await createCreatorProfile(await requireUser(request), await body(request, createProfileInput)), { status: 201 }));
