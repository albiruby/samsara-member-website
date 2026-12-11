import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Bukti transfer (maks 5 MB) dikirim lewat server action; batas bawaan 1 MB.
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
  // Halaman depan = landing statis (public/landing.html); aplikasi mulai di /masuk.
  async rewrites() {
    return { beforeFiles: [{ source: "/", destination: "/landing.html" }] };
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
