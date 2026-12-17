import type { NextConfig } from "next";

const IMMUTABLE = "public, max-age=31536000, immutable";
const rncAsset = "/community/rnc/:file([a-z0-9-]+\\.(?:js|css))";

const nextConfig: NextConfig = {
  async headers() {
    // Dev files change without rebuilding the content manifest. Keep localhost
    // revalidation so editing a room cannot leave stale scripts or artwork.
    if (process.env.NODE_ENV !== "production") return [];
    const immutable = (source: string, key: string, value: string) => ({
      source,
      has: [{ type: "query" as const, key, value }],
      headers: [{ key: "Cache-Control", value: IMMUTABLE }],
    });
    return [
      // Rooms artwork and scripts: content fingerprints from build-room-assets.mjs.
      immutable("/assets/rooms/:path*", "roomv", "[a-f0-9]{16}"),
      immutable(rncAsset, "roomv", "[a-f0-9]{16}"),
      // Every other RNC script/stylesheet is requested as file?v=<version>. A
      // changed file must ship under a new version; scripts/check-static-versions.mjs
      // fails the build when a file's bytes change but its version string did not.
      immutable(rncAsset, "v", "[A-Za-z0-9._-]+"),
    ];
  },
};

export default nextConfig;
