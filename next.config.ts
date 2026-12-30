import type { NextConfig } from "next";
import { securityHeaders } from "./lib/security-rules";

const config: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  agentRules: false,
  experimental: { agentUpgrade: false },
  headers: async () => [{ source: "/:path*", headers: securityHeaders }],
  // The account layout cannot know its path. So that the link of a mail leads
  // back after signing in, a visitor without a session cookie is sent on here.
  redirects: async () =>
    ["/account/custom", "/account/custom/:id"].map((source) => ({
      source,
      missing: [
        { type: "cookie", key: "better-auth.session_token" },
        { type: "cookie", key: "__Secure-better-auth.session_token" },
      ],
      destination: `/sign-in?next=${source}`,
      permanent: false,
    })),
};
export default config;
