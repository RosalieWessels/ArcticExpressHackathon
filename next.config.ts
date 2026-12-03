import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Lets the dev server serve its pages through a Cloudflare quick tunnel, for the claude.ai connector demo.
  allowedDevOrigins: ["*.trycloudflare.com"],
  outputFileTracingIncludes: {
    "/api/uploads/*/complete": ["./worker/*.ts"],
    "/api/jobs": ["./worker/*.ts"],
    "/api/mcp": ["./worker/*.ts"],
  },
};

export default nextConfig;
