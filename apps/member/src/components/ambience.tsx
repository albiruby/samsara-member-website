import type { ReactNode } from "react";

// Foto suasana outlet dari source-assets Samsara, disiapkan dalam dua lebar
// (800 & 1600 px) di public/ambience.
export const PHOTOS = {
  kacaPatri: { file: "kaca-patri", w: 1600, h: 2400, alt: "Jendela kaca patri berwarna di dalam Samsara", caption: "Samsara · Bogor", position: "50% 40%" },
  fasad: { file: "fasad", w: 1600, h: 1067, alt: "Pintu masuk Samsara dengan pilar putih dan papan nama", caption: "Samsara · Bogor", position: "50% 35%" },
  lounge: { file: "lounge", w: 1600, h: 1067, alt: "Lounge Samsara dengan sofa kulit oranye dan lampu meja merah", caption: "Samsara · Bogor", position: "50% 55%" },
} as const;

export type Photo = (typeof PHOTOS)[keyof typeof PHOTOS];

export function AmbienceImage({ photo, sizes, priority }: { photo: Photo; sizes: string; priority?: boolean }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- ukuran sudah disiapkan, tidak perlu optimasi ulang
    <img
      src={`/ambience/${photo.file}-1600.webp`}
      srcSet={`/ambience/${photo.file}-800.webp 800w, /ambience/${photo.file}-1600.webp 1600w`}
      sizes={sizes}
      width={photo.w}
      height={photo.h}
      alt={photo.alt}
      style={{ objectPosition: photo.position }}
      fetchPriority={priority ? "high" : undefined}
      decoding="async"
    />
  );
}

// Bingkai halaman masuk & undangan: foto + panel form (lihat .auth di globals.css).
export function AuthShell({ photo, children }: { photo: Photo; children: ReactNode }) {
  return (
    <div className="auth">
      <figure className="ambience auth-photo">
        <AmbienceImage photo={photo} sizes="(min-width: 1024px) 55vw, 100vw" priority />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/assets/samsara-white.webp" alt="Samsara Group" width={600} height={163} className="ambience-logo" />
        <figcaption>{photo.caption}</figcaption>
      </figure>
      <div className="auth-body">
        <div className="auth-inner">{children}</div>
      </div>
    </div>
  );
}
