import { publishStyle } from "@/lib/creem/styles";
import { requireUser } from "@/lib/firebase";
import { body, route } from "@/lib/http";
import { publishStyleInput } from "@/lib/schemas";

export const POST = route(async (request: Request, context: RouteContext<"/api/styles/[styleId]/publish">) => {
  const user = await requireUser(request);
  const { price, sampleAssetId, payoutStoreId, payoutEmail } = await body(request, publishStyleInput);
  // The schema requires exactly one of the two.
  const payout = payoutStoreId ? { type: "store" as const, reference: payoutStoreId } : { type: "email" as const, reference: payoutEmail! };
  return Response.json(await publishStyle(user, (await context.params).styleId, { price, payout, sampleAssetId }));
});
