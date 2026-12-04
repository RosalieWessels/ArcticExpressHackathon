import { packCurrency } from "@/lib/creem/catalog";
import { authorSharePercent, listSampleOptions } from "@/lib/creem/styles";
import { requireUser } from "@/lib/firebase";
import { route } from "@/lib/http";

/** What the sell form needs: the seller's possible sample reels, their account email for the payout invite, and the fixed share. */
export const GET = route(async (request: Request) => {
  const user = await requireUser(request);
  return Response.json({
    samples: await listSampleOptions(user),
    accountEmail: user.email ?? null,
    sharePercent: authorSharePercent,
    currency: packCurrency(),
  });
});
