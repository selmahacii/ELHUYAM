/** @type {import('next').NextConfig} */
const createNextIntlPlugin = require("next-intl/plugin");

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const securityHeaders = [
  { key: "X-Frame-Options",        value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-XSS-Protection",       value: "1; mode=block" },
  { key: "X-DNS-Prefetch-Control", value: "on" },
  { key: "Referrer-Policy",        value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy",     value: "camera=(), microphone=(), geolocation=(), payment=(self)" },
];

const cdnCacheHeaders = [
  { key: "Cache-Control", value: "public, s-maxage=600, stale-while-revalidate=3600" },
];

// Long-lived cache for truly static pages (no dynamic data)
const staticPageHeaders = [
  { key: "Cache-Control", value: "public, s-maxage=86400, stale-while-revalidate=604800" },
];

const nextConfig = {
  output: "standalone",
  serverExternalPackages: ["@prisma/client"],
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "res.cloudinary.com" },
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
      { protocol: "https", hostname: "pin.it" },
      { protocol: "https", hostname: "i.pinimg.com" },
      { protocol: "https", hostname: "**.pinimg.com" },
    ],
    unoptimized: true,
  },
  experimental: {
    serverActions: { allowedOrigins: ["localhost:3000", "localhost:3001", "elhuyam.com", "*.elhuyam.com", "www.elhuyam.com", "*.vercel.app"] },
  },
  async headers() {
    return [
      { source: "/(.*)", headers: securityHeaders },
      {
        source: "/:path*.(png|jpg|jpeg|gif|webp|svg|mp4|mov|webm|woff2|woff|ttf|ico)",
        headers: [
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
      // ── Ultra-static pages (legal/info, never change without deploy) ────────
      {
        source: "/(privacy|returns|terms|faq)",
        headers: staticPageHeaders,
      },
      // ── Dynamic public pages (product catalog, categories) — 10min CDN ─────
      {
        source: "/(|shop|categories|about|contact|shipping)",
        headers: cdnCacheHeaders,
      },
      // ── Public API endpoints served from CDN ─────────────────────────────
      {
        source: "/api/(categories|public-reviews|ping)",
        headers: cdnCacheHeaders,
      },
      // ── Shipping calculator — cached 1h (rates change rarely) ────────────
      {
        source: "/api/shipping/calculate",
        headers: [
          { key: "Cache-Control", value: "public, s-maxage=3600, stale-while-revalidate=86400" },
        ],
      },
    ];
  },
};

module.exports = withNextIntl(nextConfig);