"use client";

import { Bell, CreditCard, Gift, House, Ticket, User } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const TABS = [
  { href: "/beranda", label: "Beranda", icon: House, match: ["/beranda", "/undangan", "/notifikasi", "/riwayat", "/pengumuman"] },
  { href: "/kartu", label: "Kartu", icon: CreditCard, match: ["/kartu"] },
  { href: "/paket", label: "Paket", icon: Gift, match: ["/paket"] },
  { href: "/profil", label: "Profil", icon: User, match: ["/profil", "/masukan"] },
];

// Halaman ini punya judul dengan tombol kembali sendiri, jadi bilah logo disembunyikan di HP.
const OWN_HEADER = ["/undangan", "/notifikasi", "/riwayat"];

const isActive = (path: string, match: string[]) => match.some((m) => path === m || path.startsWith(m + "/"));

// Bilah atas: logo, undangan, dan inbox. Di tablet/desktop juga memuat menu utama.
export function MemberTopBar({ badge }: { badge: ReactNode }) {
  const path = usePathname();
  return (
    <header className={`sticky top-0 z-20 border-b border-hairline bg-canvas/95 backdrop-blur-sm ${OWN_HEADER.includes(path) ? "max-md:hidden" : ""}`}
      style={{ paddingTop: "var(--safe-top)" }}>
      <div className="m-wrap flex h-14 items-center justify-between gap-4 md:h-16">
        <Link href="/beranda" aria-label="Samsara, ke beranda" className="inline-flex min-h-11 items-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/assets/samsara-black.webp" alt="" width={600} height={163} className="h-auto w-[104px]" />
        </Link>
        <nav aria-label="Menu member" className="hidden md:block">
          <ul className="flex gap-1">
            {TABS.map(({ href, label, match }) => (
              <li key={href}>
                <Link href={href} aria-current={isActive(path, match) ? "page" : undefined}
                  className="inline-flex min-h-10 items-center rounded-xl px-4 text-sm font-medium text-muted hover:text-pine aria-[current=page]:bg-pine-soft aria-[current=page]:font-semibold aria-[current=page]:text-pine">
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex items-center gap-1">
          <Link href="/undangan" aria-label="Undangan event" className="grid size-11 place-items-center rounded-xl text-pine hover:bg-pine-soft">
            <Ticket className="size-5" strokeWidth={1.6} />
          </Link>
          <Link href="/notifikasi" aria-label="Inbox" className="relative grid size-11 place-items-center rounded-xl text-pine hover:bg-pine-soft">
            <Bell className="size-5" strokeWidth={1.6} />
            {badge}
          </Link>
        </div>
      </div>
    </header>
  );
}

// Menu bawah khusus HP (dekat jempol).
export function MemberBottomNav() {
  const path = usePathname();
  return (
    <nav aria-label="Menu member" className="fixed inset-x-0 bottom-0 z-30 border-t border-hairline bg-white md:hidden"
      style={{ paddingBottom: "max(0.5rem, var(--safe-bottom))" }}>
      <ul className="mx-auto grid max-w-md grid-cols-4 gap-1 px-2 pt-2">
        {TABS.map(({ href, label, icon: Icon, match }) => {
          const active = isActive(path, match);
          return (
            <li key={href}>
              <Link href={href} aria-current={active ? "page" : undefined}
                className={`flex flex-col items-center gap-1 rounded-xl py-1.5 text-[11px] transition-colors ${active ? "bg-pine-soft font-semibold text-pine" : "font-medium text-muted"}`}>
                <Icon className="size-5" strokeWidth={active ? 2 : 1.6} aria-hidden="true" />
                <span>{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
