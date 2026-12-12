"use client";

import { useState } from "react";
import type { ShareLink } from "@/lib/links";

const fmt = (iso: string) =>
  new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }).format(new Date(iso));

// Link sekali pakai (aktivasi tim, reset password, reset PIN): QR + salin.
export function LinkCard({ data }: { data: ShareLink }) {
  const [copied, setCopied] = useState(false);
  return (
    <section aria-label={data.title} className="bg-charcoal p-4 md:p-5">
      <div className="grid gap-6 bg-surface p-6 md:grid-cols-[auto_1fr] md:items-center md:gap-8">
        {/* eslint-disable-next-line @next/next/no-img-element -- QR dibuat di server */}
        <img src={data.qr} alt={`QR ${data.title.toLowerCase()} untuk ${data.name}`} width={200} height={200}
          className="mx-auto size-[200px] border border-outline-variant bg-white p-2" />
        <div className="flex flex-col gap-4">
          <div>
            <p className="label label-accent">{data.title}</p>
            <p className="mt-1 text-[20px] font-bold uppercase leading-tight">{data.name}</p>
            {data.phone && <p className="label mt-1">{data.phone}</p>}
          </div>
          <p className="text-[15px] leading-relaxed text-on-surface-variant">
            {data.hint} Berlaku sampai <b className="text-on-surface">{fmt(data.expiresAt)} WIB</b>.
          </p>
          <div className="flex flex-col gap-2">
            <input readOnly value={data.link} aria-label="Link" onFocus={(e) => e.currentTarget.select()}
              className="field-input font-mono text-[13px]" />
            <button type="button" className="btn btn-outline"
              onClick={async () => { await navigator.clipboard.writeText(data.link); setCopied(true); }}>
              {copied ? "Link tersalin" : "Salin link"}
            </button>
          </div>
          <p className="text-[13px] text-on-surface-variant">Link ini hanya tampil sekarang. Kalau hilang, buat link baru.</p>
        </div>
      </div>
    </section>
  );
}
