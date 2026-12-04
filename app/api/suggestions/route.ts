import { requireUser } from "@/lib/firebase";
import { AppError, body, route } from "@/lib/http";
import { suggestionsAvailability, suggestionsFor } from "@/lib/suggestions";
import { suggestionsInput } from "@/lib/schemas";

/** Suggestions for one video: `{"assetId"}`, where assetId may be a completed job ID. Returns a `SuggestionReport`. */
export const POST = route(async (request: Request) => {
  const user = await requireUser(request);
  return Response.json(await suggestionsFor(user, await body(request, suggestionsInput)));
});

/** Whether `?assetId=` can get suggestions now: `{"available", "reason?", "credits"}`. Spends nothing. */
export const GET = route(async (request: Request) => {
  const user = await requireUser(request);
  const parsed = suggestionsInput.shape.assetId.safeParse(new URL(request.url).searchParams.get("assetId"));
  if (!parsed.success) throw new AppError(400, "Add the video's assetId to check whether it can get suggestions.");
  return Response.json(await suggestionsAvailability(user, parsed.data));
});
