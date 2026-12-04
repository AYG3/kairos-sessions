import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@sentry/node", "@prisma/client"],
  /* config options here */
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
};

export default nextConfig;
