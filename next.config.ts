import type { NextConfig } from "next";
import { securityHeaders } from "./lib/security-rules";

const config: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  agentRules: false,
  experimental: { agentUpgrade: false },
  headers: async () => [{ source: "/:path*", headers: securityHeaders }],
};
export default config;
