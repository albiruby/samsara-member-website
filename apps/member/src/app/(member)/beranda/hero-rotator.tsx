"use client";

import { useEffect, useState } from "react";

export type HeroSlide = { src: string; place: string };

const EVERY = 6000;

// Foto suasana outlet berganti pelan (crossfade). Berhenti saat tab tersembunyi atau pengguna memilih gerak berkurang.
export function HeroRotator({ slides }: { slides: HeroSlide[] }) {
  const [i, setI] = useState(0);

  useEffect(() => {
    if (slides.length < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => { if (!document.hidden) setI((n) => (n + 1) % slides.length); }, EVERY);
    return () => clearInterval(t);
  }, [slides.length]);

  return (
    <>
      {slides.map((s, n) => (
        // eslint-disable-next-line @next/next/no-img-element -- foto sudah diperkecil saat diunggah
        <img key={s.src} src={s.src} alt={n === i ? `Suasana ${s.place}` : ""} aria-hidden={n !== i} decoding="async"
          loading={n < 2 ? "eager" : "lazy"} fetchPriority={n === 0 ? "high" : undefined}
          style={{ opacity: n === i ? 1 : 0, transition: "opacity 1200ms ease" }} />
      ))}
      <p className="absolute bottom-3 right-5 z-[1] font-mono text-[11px] uppercase tracking-[.06em] text-white/80 md:right-10" aria-hidden="true">{slides[i]?.place}</p>
      {slides.length > 1 && (
        <div aria-hidden="true" className="absolute bottom-4 left-5 z-[1] flex gap-1.5 md:left-10">
          {slides.map((s, n) => <span key={s.src} className={`h-0.5 rounded-full transition-all duration-500 ${n === i ? "w-5 bg-white" : "w-2 bg-white/40"}`} />)}
        </div>
      )}
    </>
  );
}
