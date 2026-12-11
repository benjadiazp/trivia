/** @type {import('next').NextConfig} */
const nextConfig = {
  // Source maps for the browser only when asked (MAP_SOURCEMAPS=1 npm run
  // build): scripts/bench-map/heap.mjs reads them to name where leaked
  // memory was allocated. Never in the deployed build.
  productionBrowserSourceMaps: process.env.MAP_SOURCEMAPS === "1",
  // The service worker must never be cached, or a fix to it would not reach
  // the browsers that already have it.
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        ],
      },
      // The map's models, height tiles and recordings carry a hash of their
      // content in the name, so a copy never goes stale. Without this the
      // host sends them with max-age=0 and every visit asks again for each
      // one (a round trip per model and tile before it can be drawn).
      // Unhashed files (terrain.json, silence.mp3) don't match.
      ...[
        "/models/:file([^/]+-[0-9a-f]{12}\\.(?:glb|bin))",
        "/terrain/:file([^/]+\\.[0-9a-f]{10}\\.(?:bin|jpg))",
        "/terrain/:dir(fine|ultra)/:file([^/]+\\.[0-9a-f]{10}\\.bin)",
        "/audio/:dir/:file([0-9a-f]{16}\\.mp3)",
        "/audio/:dir/:file([^/]+\\.[0-9a-f]{10}\\.mp3)",
      ].map((source) => ({ source, headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] })),
    ];
  },
};

module.exports = nextConfig;
