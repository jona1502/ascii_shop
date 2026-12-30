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
  redirects: async () => [
    ...[
      ["/account/custom", "/account/orders"],
      ["/account/custom/:id", "/account/custom/:id"],
    ].map(([source, next]) => ({
      source,
      missing: [
        { type: "cookie" as const, key: "better-auth.session_token" },
        { type: "cookie" as const, key: "__Secure-better-auth.session_token" },
      ],
      destination: `/sign-in?next=${next}`,
      permanent: false,
    })),
    // The list of custom orders is part of Orders.
    {
      source: "/account/custom",
      destination: "/account/orders",
      permanent: false,
    },
  ],
};
export default config;
