"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Icon, type IconName } from "./admin-icons";

type NavLink = { href: string; label: string; icon: IconName; superOnly?: boolean };
type Group = { title: string; links: NavLink[] };

const GROUPS: Group[] = [
  { title: "Operasional", links: [
    { href: "/admin", label: "Dasbor", icon: "dasbor", superOnly: true },
    { href: "/admin/scan", label: "Scan", icon: "scan", superOnly: true },
    { href: "/admin/checkin", label: "Check-in", icon: "checkin", superOnly: true },
    { href: "/admin/klaim", label: "Log klaim", icon: "klaim", superOnly: true },
  ] },
  { title: "Member & paket", links: [
    { href: "/admin/member", label: "Member", icon: "member" },
    { href: "/admin/member/baru", label: "Undang member", icon: "undang" },
    { href: "/admin/paket", label: "Paket", icon: "paket", superOnly: true },
    { href: "/admin/pembayaran", label: "Pembayaran", icon: "pembayaran", superOnly: true },
  ] },
  { title: "Konten", links: [
    { href: "/admin/event", label: "Event", icon: "event", superOnly: true },
    { href: "/admin/pengumuman", label: "Pengumuman", icon: "pengumuman", superOnly: true },
    { href: "/admin/masukan", label: "Masukan", icon: "masukan", superOnly: true },
    { href: "/admin/menu", label: "Menu", icon: "menu", superOnly: true },
    { href: "/admin/foto", label: "Foto", icon: "foto", superOnly: true },
  ] },
  { title: "Sistem", links: [
    { href: "/admin/laporan", label: "Laporan", icon: "laporan", superOnly: true },
    { href: "/admin/outlet", label: "Outlet", icon: "outlet", superOnly: true },
    { href: "/admin/tim", label: "Tim", icon: "tim", superOnly: true },
    { href: "/admin/perangkat", label: "Perangkat", icon: "perangkat", superOnly: true },
    { href: "/admin/pengaturan", label: "Pengaturan", icon: "pengaturan", superOnly: true },
    { href: "/admin/audit", label: "Audit", icon: "audit", superOnly: true },
  ] },
];

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

// Sidebar kaca terang di desktop; di HP jadi bilah atas dengan laci yang dibuka tombol menu.
export function AdminSidebar({ superadmin, name, roleLabel, outletName, logout }: {
  superadmin: boolean; name: string; roleLabel: string; outletName: string | null; logout: () => Promise<void>;
}) {
  const path = usePathname();
  // Laci tertutup sendiri saat pindah halaman: "terbuka" hanya berlaku untuk path tempat tombol ditekan.
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === path;
  const groups = GROUPS.map((g) => ({ ...g, links: g.links.filter((l) => superadmin || !l.superOnly) })).filter((g) => g.links.length);
  const all = groups.flatMap((g) => g.links);
  // Link paling spesifik yang cocok dianggap aktif.
  const active = all.filter((l) => path === l.href || (l.href !== "/admin" && path.startsWith(l.href + "/")))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;

  return (
    <>
      <header className="admin-topbar">
        <a href="/" aria-label="Samsara Group, ke halaman depan" className="inline-flex min-h-11 items-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/assets/samsara-black.webp" alt="" width={600} height={163} className="h-auto w-[104px]" />
        </a>
        <span className="label label-accent ml-3">Admin</span>
        <button type="button" className="admin-burger" aria-label={open ? "Tutup menu" : "Buka menu"} aria-expanded={open} aria-controls="admin-side"
          onClick={() => setOpenAt(open ? null : path)}>
          <Icon name={open ? "tutup" : "hamburger"} size={22} />
        </button>
      </header>
      {open && <button type="button" aria-label="Tutup menu" className="admin-scrim" onClick={() => setOpenAt(null)} />}

      <aside id="admin-side" className="admin-side" data-open={open}>
        <div className="flex shrink-0 items-center gap-3 px-6 pb-4 pt-6">
          <a href="/" aria-label="Samsara Group, ke halaman depan" className="inline-flex min-h-11 items-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/assets/samsara-black.webp" alt="" width={600} height={163} className="h-auto w-[120px]" />
          </a>
          <span className="label label-accent">Admin</span>
        </div>

        <nav aria-label="Menu admin" className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-3 py-3">
          {groups.map((g) => (
            <div key={g.title} className="flex flex-col gap-1">
              <p className="px-3 pb-1 font-mono text-[11px] uppercase tracking-[.08em] text-on-surface-variant">{g.title}</p>
              {g.links.map((l) => (
                <Link key={l.href} href={l.href} aria-current={active === l.href ? "page" : undefined} className="admin-link">
                  <Icon name={l.icon} size={19} />
                  {l.label}
                </Link>
              ))}
            </div>
          ))}
        </nav>

        <div className="flex shrink-0 items-center gap-3 border-t border-black/[.06] px-5 py-4">
          <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-black/[.06] text-sm font-bold text-on-surface">{initials(name)}</span>
          <p className="min-w-0 flex-1 leading-tight">
            <span className="block truncate text-[14px] font-semibold text-on-surface">{name}</span>
            <span className="block truncate text-[12px] text-on-surface-variant">{roleLabel}{outletName ? ` · ${outletName}` : ""}</span>
          </p>
          <span title="Sesi aktif" className="size-2 shrink-0 rounded-full bg-emerald-500" />
        </div>
        <form action={logout} className="shrink-0 px-3 pb-4">
          <button className="admin-link w-full"><Icon name="keluar" size={19} />Keluar</button>
        </form>
      </aside>
    </>
  );
}
