import type { NextConfig } from "next";

const workerFiles = ["./worker/*.ts", "./worker/prepare-runtime.sh", "./worker/skills/animate.md"];

const nextConfig: NextConfig = {
  // Lets the dev server serve its pages through a Cloudflare quick tunnel, for the claude.ai connector demo.
  allowedDevOrigins: ["*.trycloudflare.com"],
  outputFileTracingIncludes: {
    "/api/uploads/*/complete": workerFiles,
    "/api/projects/*": workerFiles,
    "/api/jobs": workerFiles,
    "/api/library": workerFiles,
    "/api/library/*": workerFiles,
    "/api/references": workerFiles,
    "/api/mcp": workerFiles,
  },
};

export default nextConfig;
