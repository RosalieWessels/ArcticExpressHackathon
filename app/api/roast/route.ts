import { requireUser } from "@/lib/firebase";
import { body, route } from "@/lib/http";
import { roastVideo } from "@/lib/roast";
import { roastInput } from "@/lib/schemas";

/** Roast one video: `{"assetId","heat?"}`, where assetId may be a completed job ID. Returns a `Roast`. */
export const POST = route(async (request: Request) => {
  const user = await requireUser(request);
  return Response.json(await roastVideo(user, await body(request, roastInput)));
});
