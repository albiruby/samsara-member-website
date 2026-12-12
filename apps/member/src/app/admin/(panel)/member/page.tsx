import type { Metadata } from "next";
import Link from "next/link";
import { formatPhone } from "@/lib/phone";
import { requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";
import { memberStatus, STATUS_STYLE, type TokenRow } from "./status";
import { ExportLink } from "@/components/export-link";

export const metadata: Metadata = { title: "Member · Admin Samsara", robots: { index: false } };
export const instant = false;

type Row = {
  id: string; name: string; phone: string; activated_at: string | null; account_status: string; joined_at: string;
  outlets: { name: string } | null; member_tokens: TokenRow[];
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
  if (staff.role !== "superadmin") query = query.eq("invited_outlet_id", staff.outlet_id!);
  if (q) {
    const digits = q.replace(/\D/g, "").replace(/^0/, "");
    // Kata kunci dibersihkan dari karakter filter PostgREST sebelum dipakai.
    const safe = q.replace(/[,()*%\\]/g, " ");
    query = digits.length >= 3 ? query.ilike("phone", `%${digits}%`) : query.ilike("name", `%${safe}%`);
  }
  const { data, error } = await query;
  if (error) console.error("daftar member gagal", error);
  const rows = (data ?? []) as unknown as Row[];

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <div className="flex flex-col gap-3">
          <p className="label label-accent">{staff.role === "superadmin" ? "Semua outlet" : staff.outlets?.name}</p>
          <h1 className="page-title">Member</h1>
          <ExportLink name="member" />
        </div>
        <Link href="/admin/member/baru" className="btn btn-dark md:w-auto md:px-8">Undang member</Link>
      </header>

      <form className="flex gap-2" role="search">
        <label className="sr-only" htmlFor="q">Cari nama atau nomor HP</label>
        <input id="q" name="q" defaultValue={q} placeholder="Cari nama atau nomor HP" className="field-input md:max-w-sm" />
        <button className="btn btn-outline !w-auto px-5">Cari</button>
      </form>

      {rows.length === 0 ? (
        <p className="border border-dashed border-outline-variant p-6 text-on-surface-variant">
          {q ? `Tidak ada member yang cocok dengan "${q}".` : "Belum ada member. Mulai dengan mengundang tamu pertama."}
        </p>
      ) : (
        <>
          <p className="label">{rows.length} member{rows.length === 200 ? " (200 terbaru)" : ""}</p>

          {/* HP: daftar kartu */}
          <ul className="lined md:hidden">
            {rows.map((m) => {
              const st = memberStatus(m);
              return (
                <li key={m.id}>
                  <Link href={`/admin/member/${m.id}`} className="flex flex-col gap-1 py-4">
                    <span className="flex items-baseline justify-between gap-3">
                      <b className="font-bold uppercase">{m.name}</b>
                      <span className={`label shrink-0 ${STATUS_STYLE[st.kind]}`}>{st.label}</span>
                    </span>
                    <span className="label">{formatPhone(m.phone)}{staff.role === "superadmin" && m.outlets ? ` · ${m.outlets.name}` : ""}</span>
                  </Link>
                </li>
              );
            })}
          </ul>

          {/* Tablet & desktop: tabel */}
          <table className="hidden w-full border-collapse text-left md:table">
            <thead>
              <tr className="border-b border-on-surface">
                <th className="label py-3 pr-4 font-medium">Nama</th>
                <th className="label py-3 pr-4 font-medium">Nomor HP</th>
                {staff.role === "superadmin" && <th className="label py-3 pr-4 font-medium">Outlet</th>}
                <th className="label py-3 pr-4 font-medium">Status</th>
                <th className="label hidden py-3 pr-4 font-medium lg:table-cell">Diundang</th>
                <th className="py-3"><span className="sr-only">Aksi</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => {
                const st = memberStatus(m);
                return (
                  <tr key={m.id} className="border-b border-outline-variant">
                    <td className="py-4 pr-4 font-semibold">{m.name}</td>
                    <td className="py-4 pr-4 font-mono text-sm">{formatPhone(m.phone)}</td>
                    {staff.role === "superadmin" && <td className="py-4 pr-4 text-sm">{m.outlets?.name}</td>}
                    <td className={`label py-4 pr-4 ${STATUS_STYLE[st.kind]}`}>{st.label}</td>
                    <td className="hidden py-4 pr-4 text-sm text-on-surface-variant lg:table-cell">{fmtDate(m.joined_at)}</td>
                    <td className="py-4 text-right">
                      <Link href={`/admin/member/${m.id}`} className="text-link !min-h-0">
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
