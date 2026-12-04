import { isAdmin } from "@/lib/admin";
import { requireUser } from "@/lib/firebase";
import { route } from "@/lib/http";

/** Whether the signed-in user may open the admin pages. The sidebar uses it to show the Admin link. */
export const GET = route(async (request: Request) => Response.json({ admin: isAdmin(await requireUser(request)) }));
