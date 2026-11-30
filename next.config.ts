import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  // Browsers honour HSTS only over HTTPS (production); on http://localhost it is ignored. One year, this host
  // and its subdomains; no preload (that is a separate, hard-to-undo opt-in).
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  // Browser tests build into their own folder (NEXT_DIST_DIR=.next-e2e) so their webpack
  // cache never mixes with regular builds or a running dev server in .next.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  output: "standalone",
  poweredByHeader: false,
  serverExternalPackages: ["@node-rs/argon2", "pino"],
  // The Run Agent page was removed (Fetch jobs replaces it); run detail pages under /run/:id stay.
  async redirects() {
    return [{ source: "/run", destination: "/profiles", permanent: false }];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
