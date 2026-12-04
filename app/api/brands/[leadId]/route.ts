import { requireUser } from "@/lib/firebase";
import { body, route } from "@/lib/http";
import { deleteBrandLead, getBrandLead, updateBrandLead } from "@/lib/keenable/brands";
import { id, updateBrandLeadInput } from "@/lib/schemas";

export const GET = route(async (request: Request, context: RouteContext<"/api/brands/[leadId]">) => {
  const user = await requireUser(request);
  return Response.json(await getBrandLead(user, id.parse((await context.params).leadId)));
});

/** Updates a lead's outreach status and notes: `{ status?, notes? }`. */
export const PATCH = route(async (request: Request, context: RouteContext<"/api/brands/[leadId]">) => {
  const user = await requireUser(request);
  const leadId = id.parse((await context.params).leadId);
  return Response.json(await updateBrandLead(user, leadId, await body(request, updateBrandLeadInput)));
});

export const DELETE = route(async (request: Request, context: RouteContext<"/api/brands/[leadId]">) => {
  const user = await requireUser(request);
  await deleteBrandLead(user, id.parse((await context.params).leadId));
  return new Response(null, { status: 204 });
});
