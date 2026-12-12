import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Bukti transfer (maks 4 MB) dikirim lewat server action; batas bawaan 1 MB.
  // Fungsi Vercel menolak body di atas 4,5 MB, jadi jangan dinaikkan melewati itu.
  experimental: { serverActions: { bodySizeLimit: "4.5mb" } },
  // Tidak ada landing page: link utama langsung membuka halaman masuk (member yang sudah
  // login diteruskan ke /beranda oleh halaman itu sendiri).
  async redirects() {
    return [{ source: "/", destination: "/masuk", permanent: false }];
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
