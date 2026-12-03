import { listContentLibrary } from "@/lib/content";
import { requireUser } from "@/lib/firebase";
import { route } from "@/lib/http";

// The creator's content library: every clip and B-roll uploaded to any of their projects, each shown once.
export const GET = route(async (request: Request) =>
  Response.json(await listContentLibrary(await requireUser(request))));
