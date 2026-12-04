import { requireUser } from "@/lib/firebase";
import { body, route } from "@/lib/http";
import { findBrandDeals, listBrandDeals } from "@/lib/keenable/brands";
import { brandScanInput } from "@/lib/schemas";

/** A scan runs a few dozen Keenable searches and two Claude passes: usually 40 to 80 seconds. */
export const maxDuration = 120;

/** The creator's brand leads (best first) and recent scans. */
export const GET = route(async (request: Request) => Response.json(await listBrandDeals(await requireUser(request))));

/** Finds brands sponsoring creators in the niche of `{ handle, niche? }` and merges them into the lead list: `{ scan, leads }`. */
export const POST = route(async (request: Request) => {
  const user = await requireUser(request);
  const { handle, niche } = await body(request, brandScanInput);
  return Response.json(await findBrandDeals(user, handle, niche || undefined), { status: 201 });
});
