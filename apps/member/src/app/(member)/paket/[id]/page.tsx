import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { fmtDate, wibToday } from "@/lib/dates";
import { METHOD_LABEL, PAY_STATUS_LABEL, STATUS_LABEL, packageDetail, requireMember, type MemberBlock } from "@/lib/member";
import { BLOCK_LABEL, rupiah } from "@/lib/packages";
import { UsageList } from "../../riwayat/usage-list";

export const metadata: Metadata = { title: "Detail paket · Samsara Membership" };
export const instant = false;

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

export default async function PaketPage({ params }: PageProps<"/paket/[id]">) {
  const member = await requireMember();
  const p = await packageDetail(member.id, (await params).id);
  if (!p) notFound();

  const today = wibToday();
  const live = p.status === "active" && p.start <= today && !p.membershipExpired;
  const period = p.end ? `${fmtDate(p.start)} – ${fmtDate(p.end)}` : `Sejak ${fmtDate(p.start)} · tanpa batas waktu`;
  const timing =
    p.status === "scheduled" || p.start > today ? `Mulai berlaku dalam ${daysBetween(today, p.start)} hari`
    : live && p.end ? (daysBetween(today, p.end) === 0 ? "Hari terakhir" : `Sisa ${daysBetween(today, p.end) + 1} hari`)
    : null;

  return (
    <>
      <section className="bg-charcoal text-white">
        <div className="wrap flex max-w-[1200px] flex-col gap-3 pb-8 pt-6 md:pb-12 md:pt-10">
          <Link href="/beranda" className="label inline-flex min-h-11 w-fit items-center !text-warm-sand hover:underline">← Beranda</Link>
          <p className="label !text-warm-sand">{STATUS_LABEL[p.status] ?? p.status} · versi {p.version}</p>
          <h1 className="page-title text-white md:!text-[48px]">{p.name}</h1>
          <p className="text-white/85">{period}</p>
          {timing && <p className="label !text-white">{timing}</p>}
        </div>
      </section>

      {p.image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={p.image} alt="" className="max-h-[320px] w-full object-cover" />
      )}

      <div className="wrap grid max-w-[1200px] gap-10 pb-24 pt-8 md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] md:gap-14 md:pb-20 md:pt-12">
        <section aria-labelledby="benefit" className="flex flex-col gap-5">
          <h2 id="benefit" className="section-title">Benefit</h2>
          {p.membershipExpired && (
            <p role="alert" className="alert">Keanggotaan kamu sudah berakhir. Benefit paket tidak bisa dipakai sampai outlet memperpanjang masa keanggotaan.</p>
          )}
          {p.description && <p className="lead">{p.description}</p>}
          <ul className="flex flex-col gap-4">
            {p.blocks.map((b) => <BlockCard key={b.id} b={b} />)}
          </ul>
          {!live && p.status === "active" && <p className="text-sm text-on-surface-variant">Benefit bisa dipakai mulai {fmtDate(p.start)}.</p>}
        </section>

        <aside className="flex flex-col gap-8">
          <section aria-labelledby="outlet" className="flex flex-col gap-2">
            <h2 id="outlet" className="label label-accent">Berlaku di</h2>
            <ul className="lined">
              {p.outlets.map((o) => <li key={o} className="py-3 font-semibold">{o}</li>)}
            </ul>
          </section>

          {p.payment && (
            <section aria-labelledby="bayar" className="flex flex-col gap-2">
              <h2 id="bayar" className="label label-accent">Pembayaran</h2>
              <p className="flex items-baseline justify-between gap-4 border-y border-outline-variant py-3">
                <span>{METHOD_LABEL[p.payment.method] ?? p.payment.method} · {rupiah(p.payment.amount)}</span>
                <span className={`label ${p.payment.status === "rejected" ? "!text-error" : ""}`}>{PAY_STATUS_LABEL[p.payment.status] ?? p.payment.status}</span>
              </p>
              {p.payment.status === "awaiting_verification" && (
                <p className="text-sm text-on-surface-variant">Bukti transfer sedang diperiksa tim Samsara. Paket tetap bisa dipakai.</p>
              )}
            </section>
          )}

          <section aria-labelledby="syarat" className="flex flex-col gap-2">
            <h2 id="syarat" className="label label-accent">Syarat & ketentuan</h2>
            <p className="whitespace-pre-line text-[15px] leading-relaxed text-on-surface-variant">{p.terms}</p>
          </section>
        </aside>

        <section aria-labelledby="pakai" className="flex flex-col gap-4 md:col-span-2">
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="pakai" className="section-title">Riwayat paket ini</h2>
            <Link href="/riwayat" className="text-link">Semua riwayat</Link>
          </div>
          <UsageList items={p.usage} showPackage={false} empty="Belum ada pemakaian untuk paket ini." />
        </section>
      </div>

      {live && (
        // Di HP: tombol tetap di bawah supaya QR cepat dibuka saat di kasir.
        <div className="fixed inset-x-0 z-10 border-t border-outline-variant bg-surface/95 p-4 backdrop-blur md:hidden" style={{ bottom: "calc(60px + var(--safe-bottom))" }}>
          <Link href="/beranda#kartu" className="btn btn-dark w-full">Tampilkan QR member</Link>
        </div>
      )}
    </>
  );
}

function BlockCard({ b }: { b: MemberBlock }) {
  const q = b.quota;
  return (
    <li className="flex flex-col gap-3 border border-outline-variant bg-white p-5">
      <p className="label label-accent">{BLOCK_LABEL[b.type]}</p>
      <p className="text-[20px] font-bold leading-tight">{b.title}</p>
      {q && (
        <div className="flex flex-col gap-2">
          {q.live && (
            <>
              <div className="flex items-baseline gap-3">
                <span className="font-mono text-[28px] font-semibold tabular-nums leading-none">{q.today}/{q.perDay}</span>
                <span className="label">terpakai hari ini</span>
              </div>
              <div className="h-1.5 bg-surface-container" aria-hidden="true">
                <div className="h-full bg-terracotta" style={{ width: `${Math.min(100, (q.today / q.perDay) * 100)}%` }} />
              </div>
            </>
          )}
          {q.maxTotal !== null && (
            <p className="text-sm text-on-surface-variant">Total {q.total} dari {q.maxTotal} klaim terpakai · sisa {Math.max(0, q.maxTotal - q.total)}</p>
          )}
          {q.note && (
            <p className={`text-[15px] font-semibold ${q.ok ? "text-[#2f5a34]" : "text-on-surface-variant"}`}>{q.note}</p>
          )}
        </div>
      )}
      <ul className="flex flex-col gap-1">
        {b.lines.map((l) => <li key={l} className="text-sm leading-relaxed text-on-surface-variant">{l}</li>)}
      </ul>
      {b.type === "discount" && <p className="text-sm">Tunjukkan QR member ke kasir sebelum membayar.</p>}
    </li>
  );
}
