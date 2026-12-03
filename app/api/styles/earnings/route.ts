import { listStyleEarnings, refreshStyleSplits } from "@/lib/creem/styles";
import { requireUser } from "@/lib/firebase";
import { route } from "@/lib/http";

export const GET = route(async (request: Request) => {
  const user = await requireUser(request);
  await refreshStyleSplits();
  return Response.json(await listStyleEarnings(user));
});
