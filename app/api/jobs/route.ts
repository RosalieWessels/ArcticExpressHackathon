import { requireUser } from "@/lib/firebase";
import { body, route } from "@/lib/http";
import { submitEdit } from "@/lib/jobs";
import { editInput } from "@/lib/schemas";

export const maxDuration = 120;

export const POST = route(async (request: Request) =>
  Response.json(await submitEdit(await requireUser(request), await body(request, editInput)), { status: 202 }));
