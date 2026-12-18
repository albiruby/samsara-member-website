"use client";

import { useEffect, useState } from "react";

export type HeroSlide = { src: string; place: string };

const EVERY = 6000;
// Foto kedua ditunda sedikit supaya tidak berebut jaringan dengan isi halaman saat pertama dibuka.
const PRELOAD_AFTER = 3000;

// Foto suasana outlet berganti pelan (crossfade). Berhenti saat tab tersembunyi atau pengguna memilih gerak berkurang.
export function HeroRotator({ slides }: { slides: HeroSlide[] }) {
  const [step, setStep] = useState(0);
  const [preload, setPreload] = useState(false);
  const i = step % slides.length;

  useEffect(() => {
    if (slides.length < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => { if (!document.hidden) setStep((n) => n + 1); }, EVERY);
    const p = setTimeout(() => setPreload(true), PRELOAD_AFTER);
    return () => { clearInterval(t); clearTimeout(p); };
  }, [slides.length]);

  return (
    <>
      {slides.map((s, n) => (
        // Foto baru diunduh menjelang gilirannya, supaya 20 foto tidak terambil sekaligus di HP.
        // eslint-disable-next-line @next/next/no-img-element -- foto sudah diperkecil saat diunggah
        <img key={s.src} src={n <= step + (preload ? 1 : 0) ? s.src : undefined} alt={n === i ? `Suasana ${s.place}` : ""} aria-hidden={n !== i} decoding="async"
          fetchPriority={n === 0 ? "high" : undefined}
          style={{ opacity: n === i ? 1 : 0, transition: "opacity 1200ms ease" }} />
      ))}
      <p className="absolute bottom-3 right-5 z-[1] font-mono text-[11px] uppercase tracking-[.06em] text-white/80 md:right-10" aria-hidden="true">{slides[i]?.place}</p>
      {slides.length > 1 && slides.length <= 8 && (
        <div aria-hidden="true" className="absolute bottom-4 left-5 z-[1] flex gap-1.5 md:left-10">
          {slides.map((s, n) => <span key={s.src} className={`h-0.5 rounded-full transition-all duration-500 ${n === i ? "w-5 bg-white" : "w-2 bg-white/40"}`} />)}
        </div>
      )}
    </>
  );
}
