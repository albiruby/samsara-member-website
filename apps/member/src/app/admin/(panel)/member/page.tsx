import type { Metadata } from "next";
import Link from "next/link";
import { formatPhone } from "@/lib/phone";
import { requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";
import { memberStatus, type MemberStatus, type TokenRow } from "./status";
import { ExportLink } from "@/components/export-link";

export const metadata: Metadata = { title: "Member · Admin Samsara", robots: { index: false } };
export const instant = false;

type Row = {
  id: string; name: string; phone: string; activated_at: string | null; account_status: string; joined_at: string;
  outlets: { name: string } | null; member_tokens: TokenRow[];
};

const STATUS_PILL: Record<MemberStatus["kind"], string> = {
  active: "bg-emerald-50 text-emerald-800", pending: "bg-amber-50 text-amber-900", expired: "bg-red-50 text-error",
};

const fmtDate = (d: string) =>
  new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta" }).format(new Date(d));

export default async function MemberListPage({ searchParams }: PageProps<"/admin/member">) {
  const staff = await requireStaff();
  const q = String((await searchParams).q ?? "").trim().slice(0, 60);

  let query = adminClient()
    .from("members")
    .select("id, name, phone, activated_at, account_status, joined_at, outlets!members_invited_outlet_id_fkey(name), member_tokens(purpose, expires_at, used_at, revoked_at, created_at)")
    .order("created_at", { ascending: false })
    .limit(200);
  // Tanpa kata kunci, admin outlet melihat member undangan outletnya. Pencarian mencakup
  // semua member, karena akun member berlaku di semua outlet.
  if (staff.role !== "superadmin" && !q) query = query.eq("invited_outlet_id", staff.outlet_id!);
  if (q) {
    const digits = q.replace(/\D/g, "").replace(/^0/, "");
    // Kata kunci dibersihkan dari karakter filter PostgREST sebelum dipakai.
    const safe = q.replace(/[,()*%\\]/g, " ");
    query = digits.length >= 3 ? query.ilike("phone", `%${digits}%`) : query.ilike("name", `%${safe}%`);
  }
  const { data, error } = await query;
  if (error) console.error("daftar member gagal", error);
  const rows = (data ?? []) as unknown as Row[];
  const isSuper = staff.role === "superadmin";
  // Outlet pengundang ditampilkan bila daftar bisa berisi member dari outlet lain.
  const showOutlet = isSuper || !!q;
  const scope = isSuper ? "Semua outlet" : q ? "Hasil dari semua outlet" : `Member undangan ${staff.outlets?.name ?? "outletmu"}`;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <div className="flex flex-col gap-3">
          <p className="label label-accent">{scope}</p>
          <h1 className="page-title">Member</h1>
          <ExportLink name="member" />
        </div>
        <Link href="/admin/member/baru" className="btn btn-dark md:w-auto md:px-8">Undang member</Link>
      </header>

      <form className="flex gap-2" role="search">
        <label className="sr-only" htmlFor="q">Cari nama atau nomor HP</label>
        <input id="q" name="q" defaultValue={q} placeholder={staff.role === "superadmin" ? "Cari nama atau nomor HP" : "Cari member semua outlet"} className="field-input md:max-w-sm" />
        <button className="btn btn-outline !w-auto px-5">Cari</button>
      </form>

      {staff.role !== "superadmin" && (
        <p className="-mt-4 text-sm text-on-surface-variant">
          {q ? "Hasil pencarian mencakup member semua outlet." : "Menampilkan member undangan outletmu. Cari nama atau nomor HP untuk melihat semua outlet."}
        </p>
      )}

      {error ? (
        <div role="alert" className="flex flex-col items-start gap-3 rounded-2xl border border-error/30 bg-white p-6">
          <p className="font-semibold text-error">Daftar member belum bisa dimuat.</p>
          <p className="text-sm text-on-surface-variant">Data member tetap tersimpan. Periksa koneksi, lalu coba lagi.</p>
          <a href={q ? `/admin/member?q=${encodeURIComponent(q)}` : "/admin/member"} className="btn btn-outline !w-auto px-5">Coba lagi</a>
        </div>
      ) : rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-outline-variant p-6 text-on-surface-variant">
          {q ? `Tidak ada member yang cocok dengan "${q}".` : "Belum ada member. Mulai dengan mengundang tamu pertama."}
        </p>
      ) : (
        <>
          <p className="label">{rows.length} member{rows.length === 200 ? " (200 terbaru)" : ""}</p>

          {/* HP: daftar kartu */}
          <ul className="card lined px-4 md:hidden">
            {rows.map((m) => {
              const st = memberStatus(m);
              return (
                <li key={m.id}>
                  <Link href={`/admin/member/${m.id}`} className="flex flex-col gap-1 py-4">
                    <span className="flex items-baseline justify-between gap-3">
                      <b className="font-bold uppercase">{m.name}</b>
                      <span className={`inline-flex shrink-0 rounded-full px-2.5 py-1 text-[12px] font-semibold ${STATUS_PILL[st.kind]}`}>{st.label}</span>
                    </span>
                    <span className="label">{formatPhone(m.phone)}{showOutlet && m.outlets ? ` · Diundang oleh ${m.outlets.name}` : ""}</span>
                  </Link>
                </li>
              );
            })}
          </ul>

          {/* Tablet & desktop: tabel */}
          <table className="dash-table card hidden w-full border-separate border-spacing-0 p-2 text-left md:table">
            <thead>
              <tr>
                <th>Nama</th>
                <th>Nomor HP</th>
                {showOutlet && <th>Diundang oleh</th>}
                <th>Status</th>
                <th className="hidden lg:table-cell">Tanggal diundang</th>
                <th><span className="sr-only">Aksi</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => {
                const st = memberStatus(m);
                return (
                  <tr key={m.id}>
                    <td className="font-semibold">{m.name}</td>
                    <td className="tabular-nums">{formatPhone(m.phone)}</td>
                    {showOutlet && <td>{m.outlets?.name ?? "-"}</td>}
                    <td><span className={`inline-flex rounded-full px-2.5 py-1 text-[12px] font-semibold ${STATUS_PILL[st.kind]}`}>{st.label}</span></td>
                    <td className="hidden text-on-surface-variant lg:table-cell">{fmtDate(m.joined_at)}</td>
                    <td className="text-right">
                      <Link href={`/admin/member/${m.id}`} className="inline-flex items-center gap-1.5 font-semibold text-terracotta-text hover:underline">
                        {st.kind === "active" ? "Detail" : "Undang ulang"}
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
