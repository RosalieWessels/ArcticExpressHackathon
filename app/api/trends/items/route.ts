import { z } from "zod";
import { requireUser } from "@/lib/firebase";
import { route } from "@/lib/http";
import { getTrendItems } from "@/lib/keenable/trends";

const query = z.object({
  minImportance: z.coerce.number().int().min(1).max(5).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

/** Newest headlines from all the creator's watches. Optional `?minImportance=1..5` and `?limit=1..100`. */
export const GET = route(async (request: Request) => {
  const user = await requireUser(request);
  const params = new URL(request.url).searchParams;
  const { minImportance, limit } = query.parse({
    minImportance: params.get("minImportance") ?? undefined,
    limit: params.get("limit") ?? undefined,
  });
  return Response.json(await getTrendItems(user, { minImportance, limit }));
});
