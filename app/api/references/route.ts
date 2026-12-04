import { requireUser } from "@/lib/firebase";
import { body, route } from "@/lib/http";
import { referenceLinkInput } from "@/lib/schemas";
import { addReferenceLink } from "@/lib/storage/links";

export const maxDuration = 120;

// Add a style reference from an Instagram, TikTok or YouTube link. The video downloads
// in the background; poll GET /api/projects/:projectId until the asset is ready or has an error.
export const POST = route(async (request: Request) =>
  Response.json(await addReferenceLink(await requireUser(request), await body(request, referenceLinkInput)), { status: 202 }));
