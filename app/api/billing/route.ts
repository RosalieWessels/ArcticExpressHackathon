import { estimateCost, getCreditBalance } from "@/lib/creem/credits";
import { requireUser } from "@/lib/firebase";
import { route } from "@/lib/http";

export const GET = route(async (request: Request) =>
  Response.json({ ...(await getCreditBalance(await requireUser(request))), editCost: estimateCost().credits }));
