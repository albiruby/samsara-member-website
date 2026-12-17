import type { Metadata } from "next";
import { Avatar } from "@/components/avatar";
import { fmtDate, wibToday } from "@/lib/dates";
import { requireMember } from "@/lib/member";
import { signedUrl } from "@/lib/upload";
import { MemberQr } from "../beranda/member-qr";

export const metadata: Metadata = { title: "Kartu · Samsara Membership" };
export const instant = false;

// Kartu member dengan QR yang discan kasir.
export default async function KartuPage() {
  const m = await requireMember();
  const photo = await signedUrl("profile-photos", m.photo_path);
  const until = m.membership_valid_until;
  const expired = !!until && until < wibToday();

  return (
    <div className="m-wrap flex flex-col gap-5 pt-5 md:pt-8">
      <header className="flex flex-col gap-1">
        <p className="samsara-mono-label text-brass">Tunjukkan ke kasir</p>
        <h1 className="font-display text-2xl font-bold tracking-tight md:text-3xl">Kartu Member</h1>
      </header>

      {expired && (
        <p role="alert" className="mx-auto w-full max-w-md rounded-2xl border border-clay/30 bg-white p-4 text-sm font-medium leading-relaxed text-clay">
          Keanggotaan kamu berakhir {fmtDate(until)}. Klaim benefit ditolak sampai outlet memperpanjang masa keanggotaan.
        </p>
      )}

      <section id="kartu" aria-label="Kartu member" className="samsara-card mx-auto w-full max-w-md overflow-hidden">
        <div className="flex items-center gap-4 bg-pine px-5 py-5 text-white">
          <Avatar name={m.name} url={photo} size={56} onDark />
          <div className="min-w-0">
            <p className="truncate font-display text-lg font-bold leading-tight">{m.name}</p>
            <p className="samsara-mono-label mt-1 text-white/70">
              Samsara Member
            </p>
          </div>
        </div>
        <div className={`px-5 pb-6 text-center ${expired ? "opacity-40" : ""}`}>
          <MemberQr />
        </div>
        <dl className="grid grid-cols-2 divide-x divide-hairline border-t border-hairline text-center">
          <div className="p-4">
            <dt className="samsara-mono-label text-muted">Member sejak</dt>
            <dd className="mt-1 text-sm font-semibold">{fmtDate(m.joined_at)}</dd>
          </div>
          <div className="p-4">
            <dt className="samsara-mono-label text-muted">Membership</dt>
            <dd className={`mt-1 text-sm font-semibold ${expired ? "text-clay" : ""}`}>
              {!until ? "Tanpa batas" : expired ? `Berakhir ${fmtDate(until)}` : `S.d. ${fmtDate(until)}`}
            </dd>
          </div>
        </dl>
      </section>
      <p className="mx-auto max-w-md text-center text-xs leading-relaxed text-muted">
        QR berganti tiap 30 detik dan tetap jalan tanpa sinyal. Tangkapan layar tidak bisa dipakai.
      </p>
    </div>
  );
}
