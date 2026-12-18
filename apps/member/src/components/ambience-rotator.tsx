"use client";

import { useEffect, useState } from "react";
import type { Photo } from "./ambience";

const EVERY = 7000;
// Foto kedua ditunda sedikit supaya tidak berebut jaringan dengan isi halaman saat pertama dibuka.
const PRELOAD_AFTER = 3000;

// Foto halaman masuk berganti pelan (crossfade), foto pertama = foto halaman itu sendiri.
// Berhenti saat tab tersembunyi atau pengguna memilih gerak berkurang. Foto berikutnya baru diunduh menjelang gilirannya.
export function AmbienceRotator({ photos, sizes }: { photos: readonly Photo[]; sizes: string }) {
  const [step, setStep] = useState(0);
  const [preload, setPreload] = useState(false);
  const i = step % photos.length;

  useEffect(() => {
    if (photos.length < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => { if (!document.hidden) setStep((n) => n + 1); }, EVERY);
    const p = setTimeout(() => setPreload(true), PRELOAD_AFTER);
    return () => { clearInterval(t); clearTimeout(p); };
  }, [photos.length]);

  return (
    <>
      {photos.map((p, n) => {
        const ready = n <= step + (preload ? 1 : 0) || step >= photos.length;
        return (
          // eslint-disable-next-line @next/next/no-img-element -- ukuran sudah disiapkan, tidak perlu optimasi ulang
          <img key={p.file}
            src={ready ? (p.src ?? `/ambience/${p.file}-1600.webp`) : undefined}
            srcSet={ready && !p.src ? `/ambience/${p.file}-800.webp 800w, /ambience/${p.file}-1600.webp 1600w` : undefined}
            sizes={sizes} width={p.w} height={p.h}
            alt={n === i ? p.alt : ""} aria-hidden={n !== i}
            style={{ objectPosition: p.position, opacity: n === i ? 1 : 0, transition: "opacity 1200ms ease" }}
            fetchPriority={n === 0 ? "high" : undefined} decoding="async" />
        );
      })}
      {/* Keterangan mengikuti foto yang sedang tampil (foto unggahan datang dari outlet yang berbeda-beda). */}
      <figcaption>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/assets/mark-white.webp" alt="" width={240} height={259} />
        {photos[i].caption}
      </figcaption>
    </>
  );
}
