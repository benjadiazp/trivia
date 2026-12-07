/** @type {import('next').NextConfig} */
const nextConfig = {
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
