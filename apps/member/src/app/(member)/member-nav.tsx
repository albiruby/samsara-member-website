"use client";

import { Bell, CreditCard, Gift, House, Ticket, User } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";

const TABS = [
  { href: "/beranda", label: "Beranda", icon: House, match: ["/beranda", "/undangan", "/notifikasi", "/riwayat", "/pengumuman"] },
  { href: "/kartu", label: "Kartu", icon: CreditCard, match: ["/kartu"] },
  { href: "/paket", label: "Paket", icon: Gift, match: ["/paket"] },
  { href: "/profil", label: "Profil", icon: User, match: ["/profil", "/masukan"] },
];

// Halaman ini punya judul dengan tombol kembali sendiri, jadi bilah logo disembunyikan di HP.
const OWN_HEADER = ["/undangan", "/notifikasi", "/riwayat"];

const isActive = (path: string, match: string[]) => match.some((m) => path === m || path.startsWith(m + "/"));

type Box = { x: number; y: number; w: number; h: number };

// Posisi tiap menu ([data-tab]) di dalam daftarnya, untuk pil yang bergeser.
// Diukur ulang lewat ResizeObserver (juga saat font selesai dimuat atau layar diputar).
function useTabBoxes(ref: RefObject<HTMLElement | null>) {
  const [boxes, setBoxes] = useState<Box[] | null>(null);
  useEffect(() => {
    const list = ref.current;
    if (!list) return;
    const tabs = [...list.querySelectorAll<HTMLElement>("[data-tab]")];
    const ro = new ResizeObserver(() =>
      setBoxes(tabs.map((t) => ({ x: t.offsetLeft, y: t.offsetTop, w: t.offsetWidth, h: t.offsetHeight }))));
    ro.observe(list);
    tabs.forEach((t) => ro.observe(t));
    return () => ro.disconnect();
  }, [ref]);
  return boxes;
}

const pillStyle = (b: Box | undefined) =>
  b ? ({ "--x": `${b.x}px`, "--y": `${b.y}px`, "--w": `${b.w}px`, "--h": `${b.h}px` } as React.CSSProperties) : undefined;

// Pil baru bergeser setelah posisi awalnya terpasang, supaya saat halaman dibuka tidak meluncur dari kiri.
function useSettled(ready: boolean) {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!ready || settled) return;
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setSettled(true)));
    return () => cancelAnimationFrame(id);
  }, [ready, settled]);
  return settled;
}

// Bilah atas kaca: logo, undangan, dan inbox. Di tablet/desktop juga memuat menu utama.
export function MemberTopBar({ badge }: { badge: ReactNode }) {
  const path = usePathname();
  const list = useRef<HTMLDivElement>(null);
  const boxes = useTabBoxes(list);
  const settled = useSettled(!!boxes);
  const [hover, setHover] = useState<number | null>(null);
  const active = TABS.findIndex((t) => isActive(path, t.match));

  return (
    <header className={`m-topbar ${OWN_HEADER.includes(path) ? "max-md:hidden" : ""}`}>
      <div className="m-wrap flex h-14 items-center justify-between gap-4 md:h-[68px]">
        <Link href="/beranda" aria-label="Samsara, ke beranda" className="m-logo inline-flex min-h-11 items-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/assets/samsara-black.webp" alt="" width={600} height={163} className="h-auto w-[104px] md:w-[116px]" />
        </Link>
        <nav aria-label="Menu member" className="hidden md:block">
          <div ref={list} className="m-tabs-top" data-ready={boxes ? "" : undefined} data-settled={settled ? "" : undefined}
            onMouseLeave={() => setHover(null)}>
            {active >= 0 && <span aria-hidden="true" className="m-pill" style={pillStyle(boxes?.[active])} />}
            <span aria-hidden="true" className="m-ghost" data-show={hover !== null && hover !== active ? "" : undefined}
              style={pillStyle(boxes?.[hover ?? active])} />
            <ul className="flex gap-1">
            {TABS.map(({ href, label, match }, i) => (
              <li key={href} onMouseEnter={() => setHover(i)}>
                <Link href={href} data-tab aria-current={isActive(path, match) ? "page" : undefined}
                  onFocus={() => setHover(i)} onBlur={() => setHover(null)} className="m-tab">
                  {label}
                </Link>
              </li>
            ))}
            </ul>
          </div>
        </nav>
        <div className="flex items-center gap-1">
          <Link href="/undangan" aria-label="Undangan event" className="m-iconbtn">
            <Ticket className="size-5" strokeWidth={1.6} />
          </Link>
          <Link href="/notifikasi" aria-label="Inbox" className="m-iconbtn relative">
            <Bell className="size-5" strokeWidth={1.6} />
            {badge}
          </Link>
        </div>
      </div>
    </header>
  );
}

// Menu bawah khusus HP (dekat jempol): bilah kaca melayang dengan pil yang bergeser.
export function MemberBottomNav() {
  const path = usePathname();
  const list = useRef<HTMLDivElement>(null);
  const boxes = useTabBoxes(list);
  const settled = useSettled(!!boxes);
  const active = TABS.findIndex((t) => isActive(path, t.match));
  return (
    <nav aria-label="Menu member" className="m-bottomnav md:hidden">
      <div ref={list} className="m-tabs-bottom" data-ready={boxes ? "" : undefined} data-settled={settled ? "" : undefined}>
        {active >= 0 && <span aria-hidden="true" className="m-pill" style={pillStyle(boxes?.[active])} />}
        <ul className="grid grid-cols-4 gap-1">
        {TABS.map(({ href, label, icon: Icon, match }) => {
          const on = isActive(path, match);
          return (
            <li key={href}>
              <Link href={href} data-tab aria-current={on ? "page" : undefined} className="m-tab">
                <Icon className="size-5" strokeWidth={on ? 2 : 1.6} aria-hidden="true" />
                <span>{label}</span>
              </Link>
            </li>
          );
        })}
        </ul>
      </div>
    </nav>
  );
}
