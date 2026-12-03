import { route } from "@/lib/http";
import { serveMedia } from "@/lib/storage";

const media = route(async (request: Request, context: RouteContext<"/api/uploads/[assetId]">) =>
  serveMedia(request, (await context.params).assetId));

export { media as GET, media as PUT };
