"use client";

import { Bell, CreditCard, Gift, House, Ticket, User } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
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

// Press & Slide: tekan lama (180 ms) di pil aktif, atau tekan lalu geser > 8 px,
// membuat pil jadi lensa kaca yang mengikuti jari. Saat dilepas pil menempel ke
// menu terdekat dan pindah halaman. Tap singkat tetap klik biasa; mouse, keyboard,
// dan desktop tidak tersentuh.
const HOLD_MS = 180;
const SLOP_PX = 8;
const RUBBER_PX = 6;
const SNAP_MS = 300;

const nearestTab = (boxes: Box[], center: number) =>
  boxes.reduce((best, b, i) => (Math.abs(b.x + b.w / 2 - center) < Math.abs(boxes[best].x + boxes[best].w / 2 - center) ? i : best), 0);

// Lewat ujung kiri/kanan pil hanya meregang sedikit (maks RUBBER_PX).
const rubber = (x: number, min: number, max: number) => {
  const pull = (over: number) => RUBBER_PX * (1 - Math.exp(-over / 24));
  if (x < min) return min - pull(min - x);
  if (x > max) return max + pull(x - max);
  return x;
};

type Gesture = {
  id: number; startX: number; startY: number; onPill: boolean; scrub: boolean;
  grab: number; x: number; idx: number; timer: number; frame: number;
};

// Menu bawah khusus HP (dekat jempol): bilah kaca melayang dengan pil yang bergeser.
export function MemberBottomNav() {
  const path = usePathname();
  const router = useRouter();
  const list = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLSpanElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const swallowClick = useRef(false);
  const boxes = useTabBoxes(list);
  const settled = useSettled(!!boxes);
  const [scrub, setScrub] = useState(false);
  const [snapping, setSnapping] = useState(false);
  const [hot, setHot] = useState<number | null>(null);
  // Menu tujuan setelah jari dilepas, sampai rute benar-benar berganti.
  const [pending, setPending] = useState<{ idx: number; from: string } | null>(null);
  const routeActive = TABS.findIndex((t) => isActive(path, t.match));
  // The scrub target stays lit until the route actually changes, then the
  // route takes over again.
  if (pending && pending.from !== path) setPending(null);
  const active = pending && pending.from === path ? pending.idx : routeActive;

  useEffect(() => {
    for (const t of TABS) router.prefetch(t.href);
  }, [router]);

  useEffect(() => () => {
    const g = gesture.current;
    if (g) { clearTimeout(g.timer); cancelAnimationFrame(g.frame); }
  }, []);

  const localX = (clientX: number) => clientX - (list.current?.getBoundingClientRect().left ?? 0);

  const paint = () => {
    const g = gesture.current;
    if (!g || !boxes || !pill.current) return;
    g.frame = 0;
    const w = boxes[0].w;
    const x = rubber(g.x - g.grab - w / 2, boxes[0].x, boxes[boxes.length - 1].x);
    pill.current.style.transform = `translate3d(${x}px, ${boxes[0].y}px, 0) scale(1.08)`;
    const idx = nearestTab(boxes, x + w / 2);
    if (idx !== g.idx) {
      g.idx = idx;
      setHot(idx);
      navigator.vibrate?.(10);
    }
  };

  const schedulePaint = () => {
    const g = gesture.current;
    if (g && !g.frame) g.frame = requestAnimationFrame(paint);
  };

  const startScrub = () => {
    const g = gesture.current;
    if (!g || g.scrub || !boxes || active < 0) return;
    clearTimeout(g.timer);
    g.scrub = true;
    const b = boxes[active];
    // Jari yang menekan di dalam pil memegang titik itu, supaya pil tidak melompat.
    g.grab = g.onPill ? g.startX - (b.x + b.w / 2) : 0;
    g.idx = active;
    try { list.current?.setPointerCapture(g.id); } catch { /* pointer sudah lepas */ }
    setSnapping(false);
    setHot(active);
    setScrub(true);
    schedulePaint();
  };

  const finish = (navigate: boolean) => {
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    clearTimeout(g.timer);
    if (g.frame) cancelAnimationFrame(g.frame);
    if (!g.scrub) return;
    swallowClick.current = true;
    setTimeout(() => { swallowClick.current = false; }, 400);
    if (pill.current) pill.current.style.transform = "";
    setScrub(false);
    setHot(null);
    setSnapping(true);
    setTimeout(() => setSnapping(false), SNAP_MS);
    if (!navigate || g.idx === routeActive) {
      setPending(null);
      return;
    }
    setPending({ idx: g.idx, from: path });
    router.push(TABS[g.idx].href);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" || !e.isPrimary || !boxes || active < 0) return;
    const x = localX(e.clientX);
    const b = boxes[active];
    gesture.current = {
      id: e.pointerId, startX: x, startY: e.clientY, onPill: x >= b.x && x <= b.x + b.w,
      scrub: false, grab: 0, x, idx: active, timer: 0, frame: 0,
    };
    if (gesture.current.onPill) gesture.current.timer = window.setTimeout(startScrub, HOLD_MS);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || e.pointerId !== g.id) return;
    g.x = localX(e.clientX);
    if (g.scrub) {
      schedulePaint();
      return;
    }
    const dx = g.x - g.startX;
    const dy = e.clientY - g.startY;
    if (Math.abs(dx) > SLOP_PX && Math.abs(dx) > Math.abs(dy)) startScrub();
    else if (Math.abs(dy) > SLOP_PX) finish(false);
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (gesture.current?.id === e.pointerId) finish(true);
  };

  const onPointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (gesture.current?.id !== e.pointerId) return;
    finish(false);
    setPending(null);
  };

  return (
    <nav aria-label="Menu member" className="m-bottomnav md:hidden">
      <div ref={list} className="m-tabs-bottom" data-ready={boxes ? "" : undefined} data-settled={settled ? "" : undefined}
        data-scrub={scrub ? "" : undefined} data-snap={snapping ? "" : undefined}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerCancel}
        onContextMenu={(e) => { if (gesture.current) e.preventDefault(); }}
        onClickCapture={(e) => {
          if (!swallowClick.current) return;
          swallowClick.current = false;
          e.preventDefault();
          e.stopPropagation();
        }}>
        {active >= 0 && <span ref={pill} aria-hidden="true" className="m-pill" style={pillStyle(boxes?.[active])} />}
        <ul className="grid grid-cols-4 gap-0.5">
        {TABS.map(({ href, label, icon: Icon, match }, i) => {
          const on = isActive(path, match);
          return (
            <li key={href}>
              <Link href={href} data-tab data-hot={hot === i ? "" : undefined} aria-current={on ? "page" : undefined}
                draggable={false} className="m-tab"
                // Pil langsung pindah saat disentuh, tidak menunggu halaman tujuan selesai dimuat.
                onClick={(e) => { if (i !== routeActive && !e.metaKey && !e.ctrlKey && !e.shiftKey) setPending({ idx: i, from: path }); }}>
                <Icon className="size-[18px]" strokeWidth={on || hot === i ? 2 : 1.6} aria-hidden="true" />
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
