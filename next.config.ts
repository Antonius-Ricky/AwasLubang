import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Keep the dev-tools badge away from the logo in the sticky nav.
  devIndicators: { position: "bottom-right" },
};

export default nextConfig;
