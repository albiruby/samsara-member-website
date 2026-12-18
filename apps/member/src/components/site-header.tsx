"use client";

import { usePathname } from "next/navigation";

// Halaman yang punya bilah atas sendiri (panel admin, halaman masuk/undangan, area member).
// Ditentukan dari URL, bukan dari body:has(...): Next menyimpan halaman sebelumnya secara tersembunyi
// di DOM, jadi selektor :has() bisa tertipu sisa halaman lama (mis. dasbor gelap setelah login).
const OWN_CHROME = [
  "/admin", "/masuk", "/u", "/p",
  "/beranda", "/kartu", "/paket", "/profil", "/riwayat", "/notifikasi", "/pengumuman", "/undangan", "/masukan", "/mulai", "/e",
];

// Bilah atas kaca untuk halaman umum (privasi, kasir, halaman tidak ditemukan).
export function SiteHeader() {
  const path = usePathname();
  if (OWN_CHROME.some((p) => path === p || path.startsWith(p + "/"))) return null;
  const label = path.startsWith("/kasir") ? "Kasir" : "Membership";
  return (
    <header className="site-header" style={{ paddingTop: "var(--safe-top)" }}>
      <div className="wrap flex h-[var(--header-h)] items-center">
        {/* <a>, bukan <Link>: halaman depan adalah HTML statis di luar router aplikasi. */}
        <a href="/" className="inline-flex min-h-11 items-center" aria-label="Samsara Group, ke halaman depan">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/assets/samsara-black.webp" alt="" width={600} height={163} className="h-auto w-[116px]" />
        </a>
        <span className="label label-accent ml-auto">{label}</span>
      </div>
    </header>
  );
}
