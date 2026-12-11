"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/admin/scan", label: "Scan" },
  { href: "/admin/klaim", label: "Log klaim" },
  { href: "/admin/member", label: "Member" },
  { href: "/admin/member/baru", label: "Undang member" },
  { href: "/admin/paket", label: "Paket" },
  { href: "/admin/pembayaran", label: "Pembayaran" },
  { href: "/admin/menu", label: "Menu" },
];

export function AdminNav() {
  const path = usePathname();
  // Link paling spesifik yang cocok dianggap aktif.
  const active = LINKS.filter((l) => path === l.href || path.startsWith(l.href + "/"))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
  return (
    <nav aria-label="Menu admin" className="-mb-px flex gap-6 overflow-x-auto">
      {LINKS.map((l) => (
        <Link key={l.href} href={l.href} aria-current={active === l.href ? "page" : undefined}
          className="inline-flex min-h-12 shrink-0 items-center border-b-2 border-transparent font-mono text-[12px] uppercase tracking-[.06em] text-on-surface-variant hover:text-on-surface aria-[current=page]:border-terracotta aria-[current=page]:text-on-surface">
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
