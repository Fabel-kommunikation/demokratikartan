import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Statisk export: sajten är bara filer och kan ligga på valfri webbserver.
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  // Sätt NEXT_PUBLIC_BASE_PATH om sajten ligger i en undermapp, t.ex. /demokratikartan
  basePath: process.env.NEXT_PUBLIC_BASE_PATH || undefined,
};

export default nextConfig;
