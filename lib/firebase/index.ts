import { authMode } from "@/lib/config";
import { AppError } from "@/lib/http";
import { store } from "@/lib/projects/store";
import type { User } from "@/types";
import { adminAuth } from "./admin";

export const demoUser: User = { id: "demo-creator", displayName: "Demo creator" };

function checkOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (origin && origin !== `http://${host}` && origin !== `https://${host}`) {
    throw new AppError(403, "Origin is not allowed.");
  }
}

/**
 * Resolves the signed-in user for web and MCP callers.
 * AUTH_MODE=demo: everyone is the single demo creator (local only).
 * AUTH_MODE=firebase: requires `Authorization: Bearer <Firebase ID token>`.
 * The first request from a new user creates their account with starting credits.
 */
export async function requireUser(request: Request): Promise<User> {
  let user: User;
  if (authMode() === "demo") {
    checkOrigin(request);
    user = demoUser;
  } else {
    const token = /^Bearer (\S+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
    if (!token) throw new AppError(401, "Sign in to continue.");
    try {
      const decoded = await adminAuth().verifyIdToken(token);
      user = { id: decoded.uid, displayName: decoded.name || decoded.email || "Creator", email: decoded.email };
    } catch {
      throw new AppError(401, "Your session has expired. Sign in again.");
    }
  }
  // Account setup only needs to happen once per user per server process.
  if (!knownUsers.has(user.id)) {
    await store().ensureUser(user);
    knownUsers.add(user.id);
  }
  return user;
}

const knownUsers = ((globalThis as typeof globalThis & { creatorStudioKnownUsers?: Set<string> })
  .creatorStudioKnownUsers ??= new Set<string>());
