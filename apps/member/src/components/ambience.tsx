import type { ReactNode } from "react";
import { loginPhotos } from "@/lib/outlet-photos";
import { AmbienceRotator } from "./ambience-rotator";

// Foto suasana outlet dari source-assets Samsara, disiapkan dalam dua lebar
// (800 & 1600 px) di public/ambience.
export const PHOTOS = {
  kacaPatri: { file: "kaca-patri", w: 1600, h: 2400, alt: "Jendela kaca patri berwarna di dalam Samsara", caption: "Samsara · Bogor", position: "50% 40%" },
  fasad: { file: "fasad", w: 1600, h: 1067, alt: "Pintu masuk Samsara dengan pilar putih dan papan nama", caption: "Samsara · Bogor", position: "50% 35%" },
  lounge: { file: "lounge", w: 1600, h: 1067, alt: "Lounge Samsara dengan sofa kulit oranye dan lampu meja merah", caption: "Samsara · Bogor", position: "50% 55%" },
} as const;

// src terisi untuk foto unggahan admin (alamat penuh); kosong = foto bawaan di public/ambience/<file>-800|1600.webp.
export type Photo = { file: string; src?: string; w: number; h: number; alt: string; caption: string; position: string };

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

// Bingkai halaman masuk, 2FA, aktivasi & reset tim: kartu kaca yang sama dengan halaman masuk member,
// ditambah label portal (mis. "Admin portal") di atas logo.
export function AuthShell({ photo, portal = "Membership", children }: { photo: Photo; portal?: string; children: ReactNode }) {
  return <GlassShell photo={photo} portal={portal}>{children}</GlassShell>;
}

// Bingkai kartu kaca untuk member (halaman masuk & undangan): latar terang, foto bersudut bulat,
// form di kartu kaca buram. HP & tablet tegak: kartu menumpang di ujung bawah foto, jadi efek
// kacanya terlihat di atas foto. Tablet mendatar & desktop: foto di kiri, kartu di kanan.
export async function GlassShell({ photo, portal, footer, children }: { photo: Photo; portal?: string; footer?: ReactNode; children: ReactNode }) {
  // Foto unggahan outlet (menu Foto) dipakai bila ada; kalau belum ada, tiga foto bawaan dengan foto halaman ini di depan.
  const uploaded = await loginPhotos();
  const list: Photo[] = uploaded.length
    ? uploaded.map((u) => ({ file: u.src, src: u.src, w: 1600, h: 1067, alt: `Suasana ${u.place}`, caption: u.place, position: "50% 50%" }))
    : [photo, ...Object.values(PHOTOS).filter((p) => p !== photo)];
  return (
    <div className="glass-auth">
      <figure className="glass-photo">
        <AmbienceRotator photos={list} sizes="(min-width: 1024px) and (orientation: landscape) 50vw, 100vw" />
      </figure>
      <div className="glass-body">
        <div className="glass-card">
          {portal && <p className="glass-portal">{portal}</p>}
          {/* <a>, bukan <Link>: halaman depan adalah HTML statis di luar router aplikasi. */}
          <a href="/" className="glass-logo" aria-label="Samsara Group, ke halaman depan">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/assets/samsara-black.webp" alt="" width={600} height={163} />
          </a>
          {children}
        </div>
        {footer && <div className="glass-foot">{footer}</div>}
      </div>
    </div>
  );
}
