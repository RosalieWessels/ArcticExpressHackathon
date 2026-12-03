import { requireUser } from "@/lib/firebase";
import { body, route } from "@/lib/http";
import { uploadInput } from "@/lib/schemas";
import { createUpload } from "@/lib/storage";

export const POST = route(async (request: Request) =>
  Response.json(await createUpload(await requireUser(request), await body(request, uploadInput)), { status: 201 }));
