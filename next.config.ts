import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Keep the dev-tools badge away from the logo in the sticky nav.
  devIndicators: { position: "bottom-right" },
  experimental: { agentUpgrade: "security" },
  // Browsers request /favicon.ico regardless of <link rel="icon">; serve the SVG mark.
  async rewrites() {
    return [{ source: "/favicon.ico", destination: "/icon.svg" }];
  },
};

export default nextConfig;
