"use client";

import { useEffect } from "react";

const OUTLETS = [
  { file: "samsara", name: "Samsara", w: 600, h: 163 },
  { file: "svarga", name: "Svarga", w: 360, h: 98 },
  { file: "grove", name: "Grove", w: 360, h: 112 },
  { file: "outpace", name: "Outpace", w: 360, h: 132 },
];
// Tanpa foto bertulisan: kolom intro sempit (potret), jadi tulisan pasti terpotong.
const PANELS = [
  { src: "/ambience/kaca-patri-800.webp", pos: "50% 40%" },
  { src: "/assets/strip-samsara-bar.webp", pos: "50% 50%" },
  { src: "/assets/strip-svarga-hall.webp", pos: "50% 50%" },
];
// Skrip kecil yang jalan sebelum halaman digambar: intro hanya tampil sekali per sesi
// (buka PWA baru = sesi baru) dan tidak di panel admin/kasir. Foto intro dimuat awal hanya saat intro tampil.
export const INTRO_GATE = `try{var p=location.pathname;if(!sessionStorage.getItem("smg-intro")&&!/^\\/(admin|kasir|api)(\\/|$)/.test(p)){document.documentElement.dataset.intro="1";${JSON.stringify(PANELS.map((x) => x.src))}.forEach(function(h){var l=document.createElement("link");l.rel="preload";l.as="image";l.href=h;document.head.appendChild(l)})}}catch(e){}`;

// loading="lazy" di semua gambar: .intro disembunyikan (display: none) kecuali saat intro tampil,
// jadi gambarnya (±250 KB) tidak ikut terunduh di setiap halaman.
const SHOW_MS = 2800; // + tirai 700 ms = 3,5 dtk sampai halaman terbuka

// Intro singkat: kolase foto suasana + logo outlet. Ketuk untuk melewati.
export function Intro() {
  useEffect(() => {
    const root = document.documentElement;
    if (root.dataset.intro !== "1") return;
    try { sessionStorage.setItem("smg-intro", "1"); } catch { /* mode privat: tampil lagi saja */ }
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t1 = setTimeout(() => { root.dataset.intro = "out"; }, reduce ? 900 : SHOW_MS);
    const t2 = setTimeout(() => { delete root.dataset.intro; }, (reduce ? 900 : SHOW_MS) + 800);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, []);

  const skip = () => {
    const root = document.documentElement;
    root.dataset.intro = "out";
    setTimeout(() => { delete root.dataset.intro; }, 800);
  };

  return (
    <div className="intro" role="presentation" aria-hidden="true" onClick={skip}>
      <div className="intro-panels">
        {PANELS.map((p, i) => (
          <div key={p.src} style={{ animationDelay: `${i * 110}ms` }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- aset statis kecil */}
            <img src={p.src} alt="" loading="lazy" style={{ objectPosition: p.pos, animationDelay: `${i * 110}ms` }} />
          </div>
        ))}
      </div>
      <div className="intro-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/assets/mark-white.webp" alt="" loading="lazy" className="intro-mark" width={240} height={259} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/assets/samsara-wordmark-white.webp" alt="" loading="lazy" className="intro-word" width={419} height={61} />
        <div className="intro-rule" />
        <ul className="intro-logos">
          {OUTLETS.map((o, i) => (
            <li key={o.file} style={{ animationDelay: `${1300 + i * 170}ms` }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/assets/${o.file}-white.webp`} alt="" loading="lazy" width={o.w} height={o.h} />
            </li>
          ))}
        </ul>
        <p className="intro-tag">Satu kartu untuk semua outlet</p>
      </div>
      <p className="intro-skip">Ketuk untuk lewati</p>
      <div className="intro-bar" />
    </div>
  );
}
