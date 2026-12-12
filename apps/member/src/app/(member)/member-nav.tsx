"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const LINKS = [
  { href: "/beranda", label: "Beranda", match: ["/beranda", "/paket", "/riwayat"] },
  { href: "/undangan", label: "Undangan", match: ["/undangan"] },
  { href: "/notifikasi", label: "Inbox", match: ["/notifikasi"] },
  { href: "/profil", label: "Profil", match: ["/profil", "/masukan"] },
];

// HP: bar bawah tetap (dekat jempol). Tablet/desktop: baris menu di bawah header.
export function MemberNav({ badge }: { badge: ReactNode }) {
  const path = usePathname();
  return (
    <nav aria-label="Menu member"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-outline-variant bg-surface/95 backdrop-blur md:static md:border-b md:border-t-0 md:bg-surface-low md:backdrop-blur-none"
      style={{ paddingBottom: "var(--safe-bottom)" }}>
      <ul className="wrap grid max-w-[1200px] grid-cols-4 md:flex md:gap-8">
        {LINKS.map((l) => {
          const active = l.match.some((m) => path === m || path.startsWith(m + "/"));
          return (
            <li key={l.href}>
              <Link href={l.href} aria-current={active ? "page" : undefined}
                className="group relative flex h-[60px] items-center justify-center font-mono text-[11px] uppercase tracking-[.06em] text-on-surface-variant aria-[current=page]:text-on-surface md:h-12 md:border-b-2 md:border-transparent md:text-[12px] md:aria-[current=page]:border-terracotta">
                <span className="relative">
                  {l.label}
                  {l.href === "/notifikasi" && badge}
                </span>
                <span aria-hidden="true" className="absolute inset-x-6 top-0 h-0.5 bg-terracotta opacity-0 group-aria-[current=page]:opacity-100 md:hidden" />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
