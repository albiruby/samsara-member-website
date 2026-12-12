"use client";

import { useEffect } from "react";

// Skrip kecil yang jalan sebelum halaman digambar: intro hanya tampil sekali per sesi
// (buka PWA baru = sesi baru) dan tidak di panel admin/kasir.
export const INTRO_GATE = `try{var p=location.pathname;if(!sessionStorage.getItem("smg-intro")&&!/^\\/(admin|kasir|api)(\\/|$)/.test(p))document.documentElement.dataset.intro="1"}catch(e){}`;

const OUTLETS = [
  { file: "samsara", name: "Samsara", w: 600, h: 163 },
  { file: "svarga", name: "Svarga", w: 360, h: 98 },
  { file: "grove", name: "Grove", w: 360, h: 112 },
  { file: "outpace", name: "Outpace", w: 360, h: 132 },
];
const PANELS = [
  { file: "kaca-patri", pos: "50% 40%" },
  { file: "fasad", pos: "40% 40%" },
  { file: "lounge", pos: "60% 55%" },
];
const SHOW_MS = 2600;

// Intro singkat: kolase foto suasana + logo outlet. Ketuk untuk melewati.
export function Intro() {
  useEffect(() => {
    const root = document.documentElement;
    if (root.dataset.intro !== "1") return;
    try { sessionStorage.setItem("smg-intro", "1"); } catch { /* mode privat: tampil lagi saja */ }
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t1 = setTimeout(() => { root.dataset.intro = "out"; }, reduce ? 900 : SHOW_MS);
    const t2 = setTimeout(() => { delete root.dataset.intro; }, (reduce ? 900 : SHOW_MS) + 450);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, []);

  const skip = () => {
    const root = document.documentElement;
    root.dataset.intro = "out";
    setTimeout(() => { delete root.dataset.intro; }, 450);
  };

  return (
    <div className="intro" role="presentation" aria-hidden="true" onClick={skip}>
      <div className="intro-panels">
        {PANELS.map((p, i) => (
          // eslint-disable-next-line @next/next/no-img-element -- aset statis kecil
          <img key={p.file} src={`/ambience/${p.file}-800.webp`} alt="" style={{ objectPosition: p.pos, animationDelay: `${i * 140}ms` }} />
        ))}
      </div>
      <div className="intro-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/assets/mark-white.webp" alt="" className="intro-mark" width={240} height={259} />
        <p className="intro-line">Samsara Group</p>
        <ul className="intro-logos">
          {OUTLETS.map((o, i) => (
            <li key={o.file} style={{ animationDelay: `${900 + i * 170}ms` }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/assets/${o.file}-white.webp`} alt="" width={o.w} height={o.h} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
