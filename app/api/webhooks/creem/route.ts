import { handleCreemWebhook } from "@/lib/creem";
import { route } from "@/lib/http";

export const POST = route(async (request: Request) => {
  await handleCreemWebhook(request);
  return Response.json({ received: true });
});
