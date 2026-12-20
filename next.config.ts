import type { NextConfig } from "next";
const config: NextConfig = {
  experimental: { cpus: 2, optimizePackageImports:["@hugeicons/core-free-icons"] },
  serverExternalPackages: ["exceljs"],
  devIndicators: false,
  poweredByHeader: false,
  reactStrictMode: true,
  turbopack: { root: process.cwd() },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
    ];
  },
};
export default config;
