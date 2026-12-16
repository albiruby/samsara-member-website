import type { NextConfig } from "next";

// Origin Supabase dipakai CSP untuk gambar/API (bucket media publik dan
// signed URL). Nilainya tersedia saat build di Vercel.
const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://*.supabase.co";
const supabaseWs = supabase.replace(/^https:/, "wss:");

// Baseline header keamanan. CSP masih Report-Only karena Next menyisipkan
// skrip inline saat hydration; laporan pelanggaran dibaca dulu sebelum
// kebijakan ini ditegakkan. Laporan masuk ke log server lewat /api/csp-report.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=()" },
  {
    key: "Content-Security-Policy-Report-Only",
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: " + supabase,
      "media-src 'self' blob: " + supabase,
      "font-src 'self' data:",
      "connect-src 'self' " + supabase + " " + supabaseWs,
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "object-src 'none'",
      // Laporan pelanggaran dikirim ke /api/csp-report (report-to untuk browser baru, report-uri untuk lama).
      "report-uri /api/csp-report",
      "report-to csp",
    ].join("; "),
  },
  { key: "Reporting-Endpoints", value: 'csp="/api/csp-report"' },
];

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Bukti transfer (maks 4 MB) dikirim lewat server action; batas bawaan 1 MB.
  // Fungsi Vercel menolak body di atas 4,5 MB, jadi jangan dinaikkan melewati itu.
  experimental: { serverActions: { bodySizeLimit: "4.5mb" } },
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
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
