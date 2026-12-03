import { createStyleCheckout } from "@/lib/creem/styles";
import { requireUser } from "@/lib/firebase";
import { route } from "@/lib/http";

export const POST = route(async (request: Request, context: RouteContext<"/api/styles/[styleId]/checkout">) => {
  const user = await requireUser(request);
  return Response.json(await createStyleCheckout(user, (await context.params).styleId, "dashboard"), { status: 201 });
});
