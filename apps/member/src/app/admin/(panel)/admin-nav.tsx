"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type NavLink = { href: string; label: string; superOnly?: boolean };

const LINKS: NavLink[] = [
  { href: "/admin", label: "Dasbor" },
  { href: "/admin/scan", label: "Scan" },
  { href: "/admin/checkin", label: "Check-in" },
  { href: "/admin/klaim", label: "Log klaim" },
  { href: "/admin/member", label: "Member" },
  { href: "/admin/member/baru", label: "Undang member" },
  { href: "/admin/paket", label: "Paket" },
  { href: "/admin/pembayaran", label: "Pembayaran" },
  { href: "/admin/event", label: "Event", superOnly: true },
  { href: "/admin/pengumuman", label: "Pengumuman", superOnly: true },
  { href: "/admin/masukan", label: "Masukan", superOnly: true },
  { href: "/admin/laporan", label: "Laporan", superOnly: true },
  { href: "/admin/perangkat", label: "Perangkat" },
  { href: "/admin/menu", label: "Menu" },
  { href: "/admin/tim", label: "Tim", superOnly: true },
  { href: "/admin/outlet", label: "Outlet", superOnly: true },
  { href: "/admin/pengaturan", label: "Pengaturan", superOnly: true },
  { href: "/admin/audit", label: "Audit", superOnly: true },
];

export function AdminNav({ superadmin }: { superadmin: boolean }) {
  const path = usePathname();
  const links = LINKS.filter((l) => superadmin || !l.superOnly);
  // Link paling spesifik yang cocok dianggap aktif.
  const active = links.filter((l) => path === l.href || (l.href !== "/admin" && path.startsWith(l.href + "/")))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
  return (
    <nav aria-label="Menu admin" className="-mb-px flex gap-6 overflow-x-auto lg:flex-wrap lg:gap-x-6 lg:gap-y-0 lg:overflow-visible">
      {links.map((l) => (
        <Link key={l.href} href={l.href} aria-current={active === l.href ? "page" : undefined}
          className="inline-flex min-h-12 shrink-0 items-center border-b-2 border-transparent font-mono text-[12px] uppercase tracking-[.06em] text-on-surface-variant hover:text-on-surface aria-[current=page]:border-terracotta aria-[current=page]:text-on-surface">
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
