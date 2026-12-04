import { requireUser } from "@/lib/firebase";
import { body, route } from "@/lib/http";
import { addLibraryLink, listStyleLibrary } from "@/lib/library";
import { refreshReferenceWork } from "@/lib/library/reference-work";
import { libraryLinkInput } from "@/lib/schemas";

// The creator's style library: saved reference videos used in every edit.
export const maxDuration = 120;
export const GET = route(async (request: Request) => {
  const user = await requireUser(request);
  return Response.json(await refreshReferenceWork(user, await listStyleLibrary(user)));
});

// Save a reel/TikTok/YouTube link. It downloads in the background; poll GET until ready or error.
export const POST = route(async (request: Request) =>
  Response.json(await addLibraryLink(await requireUser(request), await body(request, libraryLinkInput)), { status: 202 }));
