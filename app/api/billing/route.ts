import { getBilling } from "@/lib/creem";
import { requireUser } from "@/lib/firebase";
import { route } from "@/lib/http";

export const GET = route(async (request: Request) => Response.json(await getBilling(await requireUser(request))));
