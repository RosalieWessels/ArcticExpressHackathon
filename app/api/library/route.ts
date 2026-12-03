import { requireUser } from "@/lib/firebase";
import { body, route } from "@/lib/http";
import { addLibraryLink, listStyleLibrary } from "@/lib/library";
import { libraryLinkInput } from "@/lib/schemas";

// The creator's style library: saved reference videos used in every edit.
export const GET = route(async (request: Request) =>
  Response.json(await listStyleLibrary(await requireUser(request))));

// Save a reel/TikTok/YouTube link. It downloads in the background; poll GET until ready or error.
export const POST = route(async (request: Request) =>
  Response.json(await addLibraryLink(await requireUser(request), await body(request, libraryLinkInput)), { status: 202 }));
