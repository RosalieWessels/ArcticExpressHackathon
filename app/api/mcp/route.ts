import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { requireMcpUser } from "@/lib/connector";
import { route } from "@/lib/http";
import { createMcpServer } from "@/lib/mcp";

export const runtime = "nodejs";
export const maxDuration = 120;

export const POST = route(async (request: Request) => {
  // A connector key (x-api-key) identifies the creator's Claude; without one, the web sign-in applies.
  const server = createMcpServer(await requireMcpUser(request));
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
