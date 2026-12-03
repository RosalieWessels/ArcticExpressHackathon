import { publishStyle } from "@/lib/creem/styles";
import { requireUser } from "@/lib/firebase";
import { body, route } from "@/lib/http";
import { publishStyleInput } from "@/lib/schemas";

export const POST = route(async (request: Request, context: RouteContext<"/api/styles/[styleId]/publish">) => {
  const user = await requireUser(request);
  const { price, sharePercent, payoutStoreId, payoutEmail } = await body(request, publishStyleInput);
  const payout = payoutStoreId ? { type: "store" as const, reference: payoutStoreId }
    : payoutEmail ? { type: "email" as const, reference: payoutEmail } : null;
  return Response.json(await publishStyle(user, (await context.params).styleId, { price, sharePercent, payout }));
});
