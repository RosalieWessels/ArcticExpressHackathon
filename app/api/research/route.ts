import { z } from "zod";
import { requireUser } from "@/lib/firebase";
import { body, route } from "@/lib/http";
import { researchTopic } from "@/lib/keenable";
import { topic } from "@/lib/schemas";

export const POST = route(async (request: Request) => {
  await requireUser(request);
  return Response.json(await researchTopic((await body(request, z.object({ topic }))).topic));
});
