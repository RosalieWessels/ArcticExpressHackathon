import { createConnectorKey, getConnectorKeyInfo, revokeConnectorKey } from "@/lib/connector";
import { requireUser } from "@/lib/firebase";
import { route } from "@/lib/http";

/** The signed-in creator's connector key: its status (GET), a new key (POST, shown once), or revocation (DELETE). */
export const GET = route(async (request: Request) => Response.json(await getConnectorKeyInfo(await requireUser(request))));

export const POST = route(async (request: Request) =>
  Response.json(await createConnectorKey(await requireUser(request)), { status: 201, headers: { "Cache-Control": "no-store" } }));

export const DELETE = route(async (request: Request) => Response.json(await revokeConnectorKey(await requireUser(request))));
