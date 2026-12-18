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
  const live = (p.status === "active" || p.status === "scheduled") && p.start <= today && !p.membershipExpired;
  const period = p.end ? `${fmtDate(p.start)} – ${fmtDate(p.end)}` : `Sejak ${fmtDate(p.start)} · tanpa batas waktu`;
  const timing =
    p.start > today ? `Mulai berlaku dalam ${daysBetween(today, p.start)} hari`
    : live && p.end ? (daysBetween(today, p.end) === 0 ? "Hari terakhir" : `Sisa ${daysBetween(today, p.end) + 1} hari`)
    : null;

  return (
    <>
      <div className="m-wrap flex flex-col gap-6 pb-24 pt-4 md:gap-8 md:pb-10 md:pt-8">
      <section className="m-card m-hero flex flex-col gap-3 overflow-hidden !p-0">
        {p.image && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={p.image} alt="" className="max-h-[280px] w-full object-cover" />
        )}
        <div className="flex flex-col gap-3 p-5 md:p-8">
          <Link href="/paket" className="samsara-mono-label inline-flex min-h-11 w-fit items-center gap-1.5 text-muted hover:text-pine">← Paket</Link>
          <p className="samsara-mono-label flex flex-wrap items-center gap-2 text-brass">
            <span className={`size-1.5 rounded-full ${live ? "bg-emerald-600" : "bg-brass"}`} aria-hidden="true" />
            {STATUS_LABEL[p.status] ?? p.status}
          </p>
          <h1 className="page-title md:!text-[44px]">{p.name}</h1>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <p className="text-[15px] font-medium text-pine/80">{period}</p>
            {timing && <span className="m-badge samsara-mono-label">{timing}</span>}
          </div>
        </div>
      </section>

      <div className="grid gap-6 md:gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-stretch">
        <section aria-labelledby="benefit" className="flex flex-col gap-4">
          <h2 id="benefit" className="section-title">Benefit</h2>
          {p.membershipExpired && (
            <p role="alert" className="alert">Keanggotaan kamu sudah berakhir. Benefit paket tidak bisa dipakai sampai outlet memperpanjang masa keanggotaan.</p>
          )}
          {p.description && <p className="lead">{p.description}</p>}
          <ul className="flex flex-col gap-3 md:gap-4 lg:flex-1 lg:[&>li:last-child]:flex-1">
            {p.blocks.map((b) => <BlockCard key={b.id} b={b} />)}
          </ul>
          {!live && p.status === "active" && <p className="text-sm text-on-surface-variant">Benefit bisa dipakai mulai {fmtDate(p.start)}.</p>}
        </section>

        <aside className="m-card flex flex-col gap-6">
          <section aria-labelledby="outlet" className="flex flex-col gap-1">
            <h2 id="outlet" className="label label-accent">Berlaku di</h2>
            <ul className="lined">
              {p.outlets.map((o) => <li key={o} className="py-2.5 font-semibold">{o}</li>)}
            </ul>
          </section>

          {p.payment && (
            <section aria-labelledby="bayar" className="flex flex-col gap-1 border-t border-hairline pt-5">
              <h2 id="bayar" className="label label-accent">Pembayaran</h2>
              <p className="flex items-baseline justify-between gap-4 py-2.5 font-semibold">
                <span>{METHOD_LABEL[p.payment.method] ?? p.payment.method} · {rupiah(p.payment.amount)}</span>
                <span className={`label ${p.payment.status === "rejected" ? "!text-error" : ""}`}>{PAY_STATUS_LABEL[p.payment.status] ?? p.payment.status}</span>
              </p>
              {p.payment.status === "awaiting_verification" && (
                <p className="text-sm text-on-surface-variant">Bukti transfer sedang diperiksa tim Samsara. Paket tetap bisa dipakai.</p>
              )}
            </section>
          )}

          <section aria-labelledby="syarat" className="flex flex-col gap-2 border-t border-hairline pt-5">
            <h2 id="syarat" className="label label-accent">Syarat & ketentuan</h2>
            <p className="whitespace-pre-line text-[15px] leading-relaxed text-on-surface-variant">{p.terms}</p>
          </section>
        </aside>

        <section aria-labelledby="pakai" className="m-card flex flex-col gap-4 lg:col-span-2">
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="pakai" className="section-title">Riwayat paket ini</h2>
            <Link href="/riwayat" className="text-link shrink-0 whitespace-nowrap">Semua riwayat</Link>
          </div>
          <UsageList items={p.usage} showPackage={false} empty="Belum ada pemakaian untuk paket ini." />
        </section>
      </div>
      </div>

      {live && (
        // Di HP: tombol tetap di bawah supaya QR cepat dibuka saat di kasir.
        <div className="m-floatbar md:hidden">
          <Link href="/kartu" className="btn btn-dark w-full">Tampilkan QR member</Link>
        </div>
      )}
    </>
  );
}

function BlockCard({ b }: { b: MemberBlock }) {
  const q = b.quota;
  return (
    <li className="m-card flex flex-col gap-3">
      <p className="label label-accent">{BLOCK_LABEL[b.type]}</p>
      <p className="font-display text-[20px] font-bold leading-tight">{b.title}</p>
      {q && (
        <div className="flex flex-col gap-2">
          {q.live && (
            <>
              <div className="flex items-baseline gap-3">
                <span className="font-mono text-[28px] font-semibold tabular-nums leading-none">{q.today}/{q.perDay}</span>
                <span className="label">terpakai hari ini</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-pine/10" aria-hidden="true">
                <div className="h-full rounded-full bg-pine" style={{ width: `${Math.min(100, (q.today / q.perDay) * 100)}%` }} />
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
