import { mockMode } from "@/lib/config";
import { AppError } from "@/lib/http";
import type { User } from "@/types";

export const demoUser: User = { id: "demo-creator", displayName: "Demo creator" };

export async function requireUser(request: Request): Promise<User> {
  if (mockMode()) {
    const origin = request.headers.get("origin");
    const host = request.headers.get("host");
    if (origin && origin !== `http://${host}` && origin !== `https://${host}`) {
      throw new AppError(403, "Origin is not allowed.");
    }
    return demoUser;
  }
  throw new AppError(501, "Firebase token verification is not wired in V0.");
}
