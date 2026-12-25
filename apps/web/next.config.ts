import type { NextConfig } from "next";

// Where the NestJS API runs. The browser never calls it directly:
// it calls /api/... on the Next.js origin and Next.js forwards the request.
// Same origin = the httpOnly session cookie works without cross-site cookie problems.
const apiUrl = process.env.API_URL ?? "http://localhost:4000";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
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
};

export default nextConfig;
