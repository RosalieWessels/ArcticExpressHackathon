import { requireAdmin } from "@/lib/admin";
import { AppError, route } from "@/lib/http";
import { store } from "@/lib/projects/store";
import { hasJobLog, signedLogUrl } from "@/lib/storage";

/** A short-lived link to the Boat worker's log of an edit, kept in Firebase Storage. Admin only. */
export const GET = route(async (request: Request, context: RouteContext<"/api/admin/jobs/[jobId]/log">) => {
  await requireAdmin(request);
  const { jobId } = await context.params;
  const job = await store().getJob(jobId);
  if (!job || !await hasJobLog(job.ownerId, jobId)) throw new AppError(404, "No log was saved for this edit.");
  return Response.json({ url: await signedLogUrl(job.ownerId, jobId, "GET") }, { headers: { "Cache-Control": "no-store" } });
});
