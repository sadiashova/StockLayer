import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseEnv } from "node:util";
import type { NextConfig } from "next";

// Where the NestJS API runs. The browser never calls it directly:
// it calls /api/... on the Next.js origin and Next.js forwards the request.
// Same origin = the httpOnly session cookie works without cross-site cookie problems.
// Order: environment variable, then API_URL in the root .env, then the default.
// Only this one value is read from .env; the web server never gets the secrets of the API.
const rootEnv = join(process.cwd(), "../../.env");
const apiUrl =
  process.env.API_URL || (existsSync(rootEnv) && parseEnv(readFileSync(rootEnv, "utf8")).API_URL) || "http://localhost:4000";

const nextConfig: NextConfig = {
  // Browser tests run a second dev server; it gets its own build folder.
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  // Pages load their data in the browser from the API (see src/lib/api.ts),
  // so the experimental Cache Components mode is not used (decision D16).
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiUrl}/api/:path*` }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
