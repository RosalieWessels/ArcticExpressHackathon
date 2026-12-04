import { requireUser } from "@/lib/firebase";
import { AppError, body, route } from "@/lib/http";
import { roastAvailability, roastVideo } from "@/lib/roast";
import { roastInput } from "@/lib/schemas";

/** Roast one video: `{"assetId","heat?"}`, where assetId may be a completed job ID. Returns a `Roast`. */
export const POST = route(async (request: Request) => {
  const user = await requireUser(request);
  return Response.json(await roastVideo(user, await body(request, roastInput)));
});

/** Whether `?assetId=` can be roasted now: `{"available", "reason?"}`. Spends nothing. */
export const GET = route(async (request: Request) => {
  const user = await requireUser(request);
  const parsed = roastInput.shape.assetId.safeParse(new URL(request.url).searchParams.get("assetId"));
  if (!parsed.success) throw new AppError(400, "Add the video's assetId to check whether it can be roasted.");
  return Response.json(await roastAvailability(user, parsed.data));
});
