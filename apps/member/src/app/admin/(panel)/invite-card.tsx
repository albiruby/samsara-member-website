"use client";

import { useState } from "react";
import type { Invite } from "@/lib/invites";

const fmt = (iso: string) =>
  new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }).format(new Date(iso));

// Hasil undangan: QR untuk discan di HP member saat di outlet, atau link untuk disalin.
export function InviteCard({ invite }: { invite: Invite }) {
  const [copied, setCopied] = useState<boolean | "msg">(false);
  return (
    <section aria-label="Undangan siap" className="bg-charcoal p-4 md:p-5">
      <div className="grid gap-6 bg-surface p-6 md:grid-cols-[auto_1fr] md:items-center md:gap-8 md:p-8">
        {/* eslint-disable-next-line @next/next/no-img-element -- QR dibuat di server */}
        <img src={invite.qr} alt={`QR undangan untuk ${invite.name}`} width={220} height={220}
          className="mx-auto size-[220px] border border-outline-variant bg-white p-2" />
        <div className="flex flex-col gap-4">
          <div>
            <p className="label label-accent">Undangan siap</p>
            <p className="mt-1 text-[22px] font-bold uppercase leading-tight">{invite.name}</p>
            <p className="label mt-1">{invite.phone}</p>
          </div>
          <p className="text-[15px] leading-relaxed text-on-surface-variant">
            Minta member menekan Scan QR undangan di halaman masuk lalu mengarahkan kamera ke QR ini,
            atau scan dengan kamera HP biasa. Setelah terbuka, ketik nomor HP yang sama dan buat PIN.
            Berlaku sampai <b className="text-on-surface">{fmt(invite.expiresAt)} WIB</b>, sekali pakai.
          </p>
          <div className="flex flex-col gap-2">
            <input readOnly value={invite.link} aria-label="Link undangan" onFocus={(e) => e.currentTarget.select()}
              className="field-input font-mono text-[13px]" />
            <button type="button" className="btn btn-outline"
              onClick={async () => { await navigator.clipboard.writeText(invite.link); setCopied(true); }}>
              {copied === true ? "Link tersalin" : "Salin link"}
            </button>
            {invite.message && (
              <button type="button" className="btn btn-outline"
                onClick={async () => { await navigator.clipboard.writeText(invite.message!); setCopied("msg"); }}>
                {copied === "msg" ? "Pesan tersalin" : "Salin pesan + link"}
              </button>
            )}
          </div>
          <p className="text-[13px] text-on-surface-variant">
            Link ini hanya tampil sekarang. Kalau hilang, buat undangan baru dari halaman member.
          </p>
        </div>
      </div>
    </section>
  );
}
