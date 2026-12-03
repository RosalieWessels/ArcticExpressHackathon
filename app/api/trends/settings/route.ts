import { requireUser } from "@/lib/firebase";
import { body, route } from "@/lib/http";
import { getTrendSettings, saveTrendSettings } from "@/lib/keenable/trends";
import { trendSettingsInput } from "@/lib/schemas";

/** The creator's trend radar settings: which sources to search (web news, research, social platforms). */
export const GET = route(async (request: Request) => Response.json(await getTrendSettings(await requireUser(request))));

export const PUT = route(async (request: Request) => {
  const user = await requireUser(request);
  return Response.json(await saveTrendSettings(user, await body(request, trendSettingsInput)));
});
