"use client";

import { useEffect, useState } from "react";

type Photo = { src: string; place: string };
type Tab = "login" | "beranda";

const EVERY = 3000;

// Pratinjau murni tampilan (bukan halaman sungguhan): foto bergantian di bingkai HP seperti yang dilihat member.
export function PhotoPreview({ banner, login, loginIsDefault }: { banner: Photo[]; login: Photo[]; loginIsDefault: boolean }) {
  const [tab, setTab] = useState<Tab>("beranda");
  const [pick, setPick] = useState(0);
  const [paused, setPaused] = useState(false);
  const list = tab === "login" ? login : banner;
  const i = list.length ? pick % list.length : 0;
  const photo = list[i];

  useEffect(() => {
    if (paused || list.length < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => { if (!document.hidden) setPick((n) => n + 1); }, EVERY);
    return () => clearInterval(t);
  }, [paused, list.length]);

  const choose = (t: Tab) => { setTab(t); setPick(0); };

  return (
    <aside className="card flex flex-col gap-4 overflow-hidden p-5 xl:sticky xl:top-6" aria-label="Pratinjau foto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="section-title">Pratinjau</h2>
        <div role="tablist" aria-label="Halaman pratinjau" className="flex gap-1 rounded-xl bg-black/5 p-1">
          {([["beranda", "Banner beranda"], ["login", "Halaman masuk"]] as const).map(([v, label]) => (
            <button key={v} type="button" role="tab" aria-selected={tab === v} onClick={() => choose(v)}
              className={`min-h-9 rounded-lg px-3 text-[13px] font-medium ${tab === v ? "bg-white shadow-sm" : "text-on-surface-variant"}`}>{label}</button>
          ))}
        </div>
      </div>

      <div className="flex justify-center">
        <div className="relative w-full max-w-[290px] rounded-[40px] bg-[#1b1b1d] p-[8px] shadow-[0_18px_40px_-12px_rgba(0,0,0,.45),inset_0_0_0_2px_#3a3a3d]" role="img"
          aria-label={tab === "login" ? "Contoh halaman masuk dengan foto outlet" : "Contoh banner beranda member dengan foto outlet"}>
          <div className="relative flex h-[520px] flex-col overflow-hidden rounded-[32px] bg-[#eef1f0] text-[#16261F]">
            <span aria-hidden="true" className="absolute left-1/2 top-2 z-10 h-[20px] w-[76px] -translate-x-1/2 rounded-full bg-black" />
            {tab === "login" ? (
              <>
                <div className="relative mx-2 mt-8 h-[250px] shrink-0 overflow-hidden rounded-[22px] bg-[#2a2420]">
                  <Slides list={list} i={i} />
                  <Caption photo={photo} />
                </div>
                <div className="relative z-[1] -mt-12 mx-5 flex flex-col items-center gap-2 rounded-3xl bg-white/90 px-4 pb-5 pt-4 shadow-lg" aria-hidden="true">
                  <span className="text-[13px] font-semibold tracking-wide">samsara</span>
                  <b className="text-[17px] leading-tight">Masuk Member</b>
                  <span className="h-8 w-full rounded-lg bg-black/[.06]" />
                  <span className="h-8 w-full rounded-lg bg-black/[.06]" />
                  <span className="h-9 w-full rounded-full bg-[#16261F]" />
                </div>
              </>
            ) : (
              <div className="mt-9 flex flex-col gap-3 px-3" aria-hidden="true">
                <div>
                  <p className="font-mono text-[9px] uppercase tracking-wider text-black/50">Kamis · Samsara Bogor</p>
                  <b className="text-[19px] leading-tight">Selamat siang, Nama</b>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <span className="h-[62px] rounded-2xl bg-[#16261F]" />
                  <span className="h-[62px] rounded-2xl bg-white" />
                </div>
                <div className="overflow-hidden rounded-2xl bg-white shadow-sm">
                  <div className="relative aspect-[16/10] overflow-hidden bg-[#2a2420]">
                    <Slides list={list} i={i} />
                    <span className="absolute bottom-2 right-3 z-[1] font-mono text-[8px] uppercase tracking-wider text-white/90 [text-shadow:0_1px_6px_rgba(0,0,0,.5)]">{photo?.place.replace(" · ", "  ·  ")}</span>
                  </div>
                  <div className="px-3 py-2.5">
                    <p className="font-mono text-[8px] uppercase tracking-wider text-black/50">Undangan event</p>
                    <b className="text-[12px]">Belum ada undangan baru</b>
                  </div>
                </div>
                <span className="h-16 rounded-2xl bg-white/80" />
              </div>
            )}
          </div>
        </div>
      </div>

      {list.length > 0 && (
        <>
          <ul className="flex max-h-[104px] flex-wrap justify-center gap-1.5 overflow-y-auto" aria-label="Daftar foto pratinjau">
            {list.map((p, n) => (
              <li key={`${p.src}-${n}`}>
                <button type="button" onClick={() => { setPick(n); setPaused(true); }} aria-label={`Foto ${n + 1}, ${p.place}`} aria-current={n === i ? "true" : undefined}
                  className={`block overflow-hidden rounded-md border-2 ${n === i ? "border-[#B4451F]" : "border-transparent"}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.src} alt="" loading="lazy" className="h-9 w-12 object-cover" />
                </button>
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-between gap-3 text-sm text-on-surface-variant">
            <span>Foto {i + 1} dari {list.length} · {photo?.place}</span>
            <button type="button" onClick={() => setPaused((v) => !v)} className="shrink-0 font-semibold text-on-surface underline">{paused ? "Putar" : "Jeda"}</button>
          </div>
        </>
      )}

      <p className="flex items-start gap-2 border-t border-black/[.08] pt-4 text-sm text-on-surface-variant">
        {tab === "login"
          ? loginIsDefault
            ? "Belum ada foto unggahan, jadi halaman masuk dan aktivasi memakai tiga foto bawaan (lounge, fasad, kaca patri)."
            : "Halaman masuk dan aktivasi hanya memakai foto unggahan, bergantian tiap 7 detik. Foto bawaan outlet tidak ikut."
          : "Banner beranda memakai foto unggahan tiap outlet, dan foto bawaan bagi outlet yang belum mengunggah. Gantinya di pratinjau dipercepat."}
      </p>
    </aside>
  );
}

function Slides({ list, i }: { list: Photo[]; i: number }) {
  return (
    <>
      {list.map((p, n) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={`${p.src}-${n}`} src={p.src} alt="" loading={Math.abs(n - i) <= 1 ? "eager" : "lazy"}
          className="absolute inset-0 size-full object-cover transition-opacity duration-700" style={{ opacity: n === i ? 1 : 0 }} />
      ))}
    </>
  );
}

function Caption({ photo }: { photo?: Photo }) {
  return <span className="absolute left-3 top-3 z-[1] font-mono text-[8px] uppercase tracking-wider text-white/90 [text-shadow:0_1px_6px_rgba(0,0,0,.5)]">{photo?.place}</span>;
}
