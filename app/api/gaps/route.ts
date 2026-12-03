import { requireUser } from "@/lib/firebase";
import { body, route } from "@/lib/http";
import { analyzeCreator, listGapAnalyses } from "@/lib/keenable/gaps";
import { createGapAnalysisInput } from "@/lib/schemas";

/** An analysis reads several Instagram pages through Keenable: usually 30 to 60 seconds. */
export const maxDuration = 120;

/** The creator's content gap analyses, newest first (at most 20). */
export const GET = route(async (request: Request) => Response.json(await listGapAnalyses(await requireUser(request))));

/** Analyses an Instagram handle (`{ handle }`: "@x", "x" or a profile URL) and returns the saved `GapAnalysis`. */
export const POST = route(async (request: Request) => {
  const user = await requireUser(request);
  const { handle } = await body(request, createGapAnalysisInput);
  return Response.json(await analyzeCreator(user, handle), { status: 201 });
});
