import type { Metadata } from "next";
import Link from "next/link";
import { fmtDate } from "@/lib/dates";
import { rupiah } from "@/lib/packages";
import { requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";
import { VerifyForm } from "./verify-form";
import { ExportLink } from "@/components/export-link";

export const metadata: Metadata = { title: "Pembayaran · Admin Samsara", robots: { index: false } };
export const instant = false;

type Row = {
  id: string; method: string; amount_idr: number; amount_note: string | null; esb_receipt_no: string | null; paid_on: string;
  proof_path: string | null; status: string; rejection_reason: string | null; created_at: string;
  members: { id: string; name: string }; outlets: { name: string };
  recorder: { name: string } | null;
  assignments: { packages: { name: string } }[];
};

const METHOD: Record<string, string> = { cash: "Tunai", qris: "QRIS", card: "Kartu", bank_transfer: "Transfer", complimentary: "Komplimen", gateway: "Online" };
const STATUS: Record<string, string> = { paid: "Lunas", awaiting_verification: "Menunggu verifikasi", verified: "Terverifikasi", rejected: "Ditolak", refunded: "Dikembalikan" };

export default async function PembayaranPage() {
  const staff = await requireStaff();
  const db = adminClient();
  let q = db.from("payments")
    .select(`id, method, amount_idr, amount_note, esb_receipt_no, paid_on, proof_path, status, rejection_reason, created_at,
      members(id, name), outlets(name), recorder:staff_accounts!payments_recorded_by_fkey(name), assignments(packages(name))`)
    .order("created_at", { ascending: false }).limit(100);
  if (staff.role !== "superadmin") q = q.eq("outlet_id", staff.outlet_id!);
  const { data, error } = await q;
  if (error) console.error("daftar pembayaran gagal", error);
  const rows = (data ?? []) as unknown as Row[];
  const waiting = rows.filter((r) => r.status === "awaiting_verification");
  const others = rows.filter((r) => r.status !== "awaiting_verification");

  // Link bukti transfer berlaku 10 menit; bucket-nya privat.
  const proofUrls = new Map<string, string>();
  const paths = waiting.map((r) => r.proof_path).filter((p): p is string => !!p);
  if (paths.length) {
    const { data: signed } = await db.storage.from("payment-proofs").createSignedUrls(paths, 600);
    for (const s of signed ?? []) if (s.path && s.signedUrl) proofUrls.set(s.path, s.signedUrl);
  }

  return (
    <div className="flex flex-col gap-10">
      <header className="flex flex-col gap-3">
        <p className="label label-accent">{staff.role === "superadmin" ? "Semua outlet" : staff.outlets?.name}</p>
        <h1 className="page-title">Pembayaran</h1>
          <ExportLink name="pembayaran" />
        <p className="lead max-w-2xl">Pembayaran tercatat saat paket di-assign. Transfer bank menunggu verifikasi superadmin; paketnya sudah aktif sejak di-assign.</p>
      </header>

      <section className="card flex flex-col gap-4 p-5 md:p-6" aria-labelledby="menunggu">
        <h2 id="menunggu" className="section-title">Menunggu verifikasi · {waiting.length}</h2>
        {waiting.length === 0 ? (
          <p className="border border-dashed border-outline-variant p-5 text-on-surface-variant">Tidak ada transfer yang menunggu.</p>
        ) : (
          <ul className="grid gap-4 lg:grid-cols-2">
            {waiting.map((r) => (
              <li key={r.id} className="flex flex-col gap-4 border border-outline-variant bg-white p-5">
                <div className="flex items-baseline justify-between gap-3">
                  <Link href={`/admin/member/${r.members.id}`} className="font-bold uppercase underline-offset-4 hover:underline">{r.members.name}</Link>
                  <span className="font-mono">{rupiah(r.amount_idr)}</span>
                </div>
                <p className="text-sm text-on-surface-variant">
                  {r.assignments.map((a) => a.packages.name).join(", ")} · {r.outlets.name} · bayar {fmtDate(r.paid_on)} · dicatat {r.recorder?.name ?? "-"}
                  {r.amount_note && <><br />Catatan: {r.amount_note}</>}
                </p>
                {r.proof_path && proofUrls.get(r.proof_path) && (
                  <a href={proofUrls.get(r.proof_path)} target="_blank" rel="noreferrer" className="text-link self-start">Lihat bukti transfer ↗</a>
                )}
                {staff.role === "superadmin" ? <VerifyForm paymentId={r.id} /> : <p className="label">Menunggu superadmin</p>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card flex flex-col gap-4 p-5 md:p-6" aria-labelledby="riwayat">
        <h2 id="riwayat" className="section-title">Riwayat · 100 terbaru</h2>
        {others.length === 0 ? <p className="text-on-surface-variant">Belum ada pembayaran.</p> : (
          <ul className="lined">
            {others.map((r) => (
              <li key={r.id} className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 py-3">
                <span><Link href={`/admin/member/${r.members.id}`} className="font-semibold hover:underline">{r.members.name}</Link>
                  <span className="text-on-surface-variant"> · {r.assignments.map((a) => a.packages.name).join(", ")}</span></span>
                <span className="font-mono text-sm">{rupiah(r.amount_idr)}</span>
                <span className="label">{METHOD[r.method] ?? r.method}{r.esb_receipt_no ? ` · ${r.esb_receipt_no}` : ""} · {r.outlets.name} · {fmtDate(r.paid_on)}</span>
                <span className={`label ${r.status === "rejected" ? "!text-error" : ""}`}>{STATUS[r.status] ?? r.status}</span>
                {r.rejection_reason && <span className="col-span-full text-sm text-error">Alasan: {r.rejection_reason}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
