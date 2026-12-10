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
    ];
  },
};

module.exports = nextConfig;
