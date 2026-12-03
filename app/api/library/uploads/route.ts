import { requireUser } from "@/lib/firebase";
import { body, route } from "@/lib/http";
import { createLibraryUpload } from "@/lib/library";
import { libraryUploadInput } from "@/lib/schemas";

// Signed PUT URL for uploading a video file straight into the style library.
export const POST = route(async (request: Request) =>
  Response.json(await createLibraryUpload(await requireUser(request), await body(request, libraryUploadInput)), { status: 201 }));
