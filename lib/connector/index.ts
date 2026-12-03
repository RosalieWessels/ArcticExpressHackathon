import { createHash, randomBytes } from "node:crypto";
import { appUrl } from "@/lib/config";
import { requireUser } from "@/lib/firebase";
import { AppError } from "@/lib/http";
import { store, type ConnectorKeyRecord } from "@/lib/projects/store";
import type { User } from "@/types";

/*
 * Connector keys let a creator connect their own Claude (claude.ai, Claude Desktop or Claude Code) to
 * the MCP endpoint. Claude sends the key as a fixed `x-api-key` header, which custom connectors
 * support with "No sign in". Firebase ID tokens can't be used there: they expire after an hour.
 *
 * Each user has at most one key. Only its SHA-256 hash is stored, so a lost key can't be shown
 * again, only replaced. Keys work only on /api/mcp.
 */

const prefix = "csk_";
const keyPattern = /^csk_[A-Za-z0-9_-]{43}$/;

const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");

/** When true, /api/mcp refuses calls without a connector key. Set it when the app is reachable from the internet. */
export const connectorKeyRequired = () => process.env.CONNECTOR_KEY_REQUIRED === "true";

export function mcpUrl() {
  return appUrl("/api/mcp");
}

/** Whether claude.ai can reach the MCP URL: it connects from Anthropic's cloud, so it needs public HTTPS. */
function publiclyReachable(url: string) {
  const { protocol, hostname, port } = new URL(url);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(hostname) || hostname.endsWith(".local");
  return protocol === "https:" && !local && (port === "" || port === "443");
}

const view = (record: ConnectorKeyRecord | undefined) => {
  const url = mcpUrl();
  return {
    mcpUrl: url,
    header: "x-api-key",
    publicUrl: publiclyReachable(url),
    keyRequired: connectorKeyRequired(),
    key: record ? { last4: record.last4, createdAt: record.createdAt } : null,
  };
};

export async function getConnectorKeyInfo(user: User) {
  return view(await store().getUserConnectorKey(user.id));
}

/** Creates the user's connector key, replacing the old one. The plain key is returned only here. */
export async function createConnectorKey(user: User) {
  const key = prefix + randomBytes(32).toString("base64url");
  const record: ConnectorKeyRecord = {
    hash: hashKey(key), userId: user.id, displayName: user.displayName, email: user.email,
    last4: key.slice(-4), createdAt: new Date().toISOString(),
  };
  await store().saveConnectorKey(record);
  return { ...view(record), secret: key };
}

export async function revokeConnectorKey(user: User) {
  await store().deleteUserConnectorKey(user.id);
  return view(undefined);
}

/** The connector key from `x-api-key`, or from `Authorization: Bearer csk_…`. */
function presentedKey(request: Request) {
  const header = request.headers.get("x-api-key")?.trim();
  if (header) return header;
  const bearer = /^Bearer (\S+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  return bearer?.startsWith(prefix) ? bearer : undefined;
}

/**
 * Resolves the user for an MCP call. A connector key wins; without one the call falls back to the
 * web sign-in (`requireUser`), unless CONNECTOR_KEY_REQUIRED=true.
 */
export async function requireMcpUser(request: Request): Promise<User> {
  const key = presentedKey(request);
  if (key) {
    const record = keyPattern.test(key) ? await store().getConnectorKey(hashKey(key)) : undefined;
    if (!record) throw new AppError(401, "This connector key is not valid. Create a new one under Connect Claude on the dashboard.");
    return { id: record.userId, displayName: record.displayName, email: record.email };
  }
  if (connectorKeyRequired()) {
    throw new AppError(401, "Add your connector key as the x-api-key header. Create one under Connect Claude on the dashboard.");
  }
  // Browser-style callers without a key keep the origin check.
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(appUrl("/")).origin) throw new AppError(403, "Origin is not allowed.");
  return requireUser(request);
}
