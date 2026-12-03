import { getCheckoutStatus } from "@/lib/creem";
import { requireUser } from "@/lib/firebase";
import { route } from "@/lib/http";

export const GET = route(async (request: Request, context: RouteContext<"/api/billing/checkouts/[requestId]">) =>
  Response.json(await getCheckoutStatus(await requireUser(request), (await context.params).requestId)));
