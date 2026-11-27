import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,

  // `msedge-tts` opens a raw WebSocket; keep it out of the bundler so Node
  // resolves its `ws` dependency normally on Vercel.
  serverExternalPackages: ["msedge-tts"],

  // `database/` is read at runtime by the seed script and by the local
  // fallbacks in `/api/config`, `/api/admin/knowledge` and `loadIdentity()`.
  // Vercel only uploads traced files, so opt the folder in explicitly.
  outputFileTracingIncludes: {
    "/*": ["./database/**/*"],
  },

  images: {
    // Google account avatars shown in the admin sidebar.
    remotePatterns: [
      { protocol: "https", hostname: "lh3.googleusercontent.com", pathname: "/**" },
      { protocol: "https", hostname: "*.googleusercontent.com", pathname: "/**" },
    ],
  },

  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), geolocation=(), microphone=(self)",
          },
          { key: "X-DNS-Prefetch-Control", value: "on" },
        ],
      },
      {
        // Never let a CDN cache API responses that depend on the request.
        source: "/api/:path*",
        headers: [{ key: "Cache-Control", value: "no-store, max-age=0" }],
      },
    ];
  },
};

export default nextConfig;
