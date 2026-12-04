import { requireUser } from "@/lib/firebase";
import { AppError, route } from "@/lib/http";
import { scheduleReferenceWork } from "@/lib/library/reference-work";
import { requireProject } from "@/lib/projects";
import { store } from "@/lib/projects/store";
import { id } from "@/lib/schemas";
import { confirmUploaded } from "@/lib/storage";

export const maxDuration = 120;

export const POST = route(async (request: Request, context: RouteContext<"/api/uploads/[assetId]/complete">) => {
  const user = await requireUser(request);
  const assetId = id.parse((await context.params).assetId);
  const asset = await store().getAsset(assetId);
  if (!asset || asset.kind === "output") throw new AppError(404, "Upload not found.");
  await requireProject(user, asset.projectId);
  const ready = await confirmUploaded(asset, user.id);
  if (!ready.ready) throw new AppError(409, "The upload has not reached storage yet.");
  return Response.json({ asset: ready.kind === "reference" ? (await scheduleReferenceWork(user.id, ready)) ?? ready : ready });
});
