import { createCheckout } from "@/lib/creem";
import { requireUser } from "@/lib/firebase";
import { route } from "@/lib/http";

export const POST = route(async (request: Request) =>
  Response.json(await createCheckout(await requireUser(request)), { status: 201 }));
