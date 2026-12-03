import { route } from "@/lib/http";
import { handleKeenableWebhook } from "@/lib/keenable/trends";

/** Keenable monitor deliveries. The signature is checked against the raw body, so read it before any parsing. */
export const POST = route(async (request: Request) => {
  const raw = await request.text();
  await handleKeenableWebhook(raw, request.headers);
  return Response.json({ received: true });
});
