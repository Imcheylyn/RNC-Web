import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async headers() {
    // Dev files change without rebuilding the content manifest. Keep localhost
    // revalidation so editing a room cannot leave stale scripts or artwork.
    if (process.env.NODE_ENV !== "production") return [];
    return ["/assets/rooms/:path*", "/community/rnc/:file([a-z0-9-]+\\.(?:js|css))"].map(source => ({
      source,
      has: [{ type: "query" as const, key: "roomv", value: "[a-f0-9]{16}" }],
      headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
    }));
  },
};

export default nextConfig;
