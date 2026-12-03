import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { appUrl } from "@/lib/config";
import { requireUser } from "@/lib/firebase";
import { AppError, route } from "@/lib/http";
import { createMcpServer } from "@/lib/mcp";

export const runtime = "nodejs";

export const POST = route(async (request: Request) => {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(appUrl("/")).origin) throw new AppError(403, "Origin is not allowed.");
  const server = createMcpServer(await requireUser(request));
  const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
  try {
    await server.connect(transport);
    return await transport.handleRequest(request);
  } finally {
    await server.close();
  }
});

const methodNotAllowed = () => new Response(null, { status: 405, headers: { Allow: "POST" } });
export { methodNotAllowed as GET, methodNotAllowed as DELETE };
