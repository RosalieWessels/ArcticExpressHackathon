import { createCheckout } from "@/lib/creem";
import { requireUser } from "@/lib/firebase";
import { body, route } from "@/lib/http";
import { checkoutInput } from "@/lib/schemas";

export const POST = route(async (request: Request) => {
  const user = await requireUser(request);
  return Response.json(await createCheckout(user, await body(request, checkoutInput), "dashboard"), { status: 201 });
});
