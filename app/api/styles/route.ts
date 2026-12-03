import { creemMode } from "@/lib/creem/client";
import { listStyles, refreshStyleSplits } from "@/lib/creem/styles";
import { requireUser } from "@/lib/firebase";
import { route } from "@/lib/http";

export const GET = route(async (request: Request) => {
  const user = await requireUser(request);
  await refreshStyleSplits();
  return Response.json({ mode: creemMode(), styles: await listStyles(user) });
});
