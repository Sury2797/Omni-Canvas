import type { NextConfig } from "next";
import { providers } from "./lib/cloudRouter";
const config: NextConfig = {
  env: { NEXT_PUBLIC_OMNI_AUTO: providers().some(r=>r.name!=="Nebius")?"yes":"no" },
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
