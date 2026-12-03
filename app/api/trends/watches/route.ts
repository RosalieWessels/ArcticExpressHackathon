import { requireUser } from "@/lib/firebase";
import { body, route } from "@/lib/http";
import { createTrendWatch, listTrendWatches } from "@/lib/keenable/trends";
import { createTrendWatchInput } from "@/lib/schemas";

/** The creator's trend watches, refreshed from Keenable. */
export const GET = route(async (request: Request) => Response.json(await listTrendWatches(await requireUser(request))));

/** Starts watching a niche with a Keenable monitor. */
export const POST = route(async (request: Request) => {
  const user = await requireUser(request);
  const input = await body(request, createTrendWatchInput);
  return Response.json(await createTrendWatch(user, input), { status: 201 });
});
