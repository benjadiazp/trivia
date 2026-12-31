/** @type {import('next').NextConfig} */
const nextConfig = {
  // A static site: `next build` writes every page and file to out/, which
  // Cloudflare serves (wrangler.jsonc). There is no Next server in
  // production, so the cache rules live in public/_headers and the voice
  // clips' byte ranges in worker/index.ts. Test a build with
  // `npm run serve` (wrangler dev on out/): `next start` refuses an export.
  output: "export",
  // Read by the layout only, which draws it into every page (data-version).
  // Never in a file for the browser: its name would change with every build,
  // and the devices that saved the site would download it again.
  env: { BUILD_VERSION: Date.now().toString(36) },
  // No image server either: the prize photos are already sized WebP.
  images: { unoptimized: true },
  // Source maps for the browser only when asked (MAP_SOURCEMAPS=1 npm run
  // build): scripts/bench-map/heap.mjs reads them to name where leaked
  // memory was allocated. Never in the deployed build.
  productionBrowserSourceMaps: process.env.MAP_SOURCEMAPS === "1" || process.env.MAP_PROFILE === "1",
  // MAP_PROFILE=1 npm run build: a profiling build, unminified, so the
  // benchmarks' profiles keep every function's own name and V8 doesn't
  // fold our closures into three's render (plans/performance-assessment.md).
  ...(process.env.MAP_PROFILE === "1" ? { experimental: { turbopackMinify: false } } : {}),
};

module.exports = nextConfig;
