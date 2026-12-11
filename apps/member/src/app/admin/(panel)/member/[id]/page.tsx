import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formatPhone } from "@/lib/phone";
import { canManageOutlet, requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";
import { memberStatus, STATUS_STYLE, type TokenRow } from "../status";
import { Reissue } from "./reissue";

export const metadata: Metadata = { title: "Detail member · Admin Samsara", robots: { index: false } };
export const instant = false;

type Member = {
  id: string; name: string; phone: string; activated_at: string | null; account_status: string; joined_at: string;
  invited_outlet_id: string; outlets: { name: string; city: string | null } | null;
  staff_accounts: { name: string } | null; member_tokens: TokenRow[];
  assignments: { id: string; status: string; start_date: string; end_date: string | null; packages: { name: string } }[];
};

const fmt = (d: string, time = false) => new Intl.DateTimeFormat("id-ID", {
  day: "numeric", month: "long", year: "numeric", ...(time ? { hour: "2-digit", minute: "2-digit" } : {}), timeZone: "Asia/Jakarta",
}).format(new Date(d));

export default async function MemberDetailPage({ params }: PageProps<"/admin/member/[id]">) {
  const staff = await requireStaff();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();

  const { data } = await adminClient()
    .from("members")
    .select(`id, name, phone, activated_at, account_status, joined_at, invited_outlet_id,
      outlets!members_invited_outlet_id_fkey(name, city), staff_accounts!members_invited_by_fkey(name),
      member_tokens(purpose, expires_at, used_at, revoked_at, created_at),
      assignments(id, status, start_date, end_date, packages!inner(name))`)
    .eq("id", id)
    .maybeSingle();
  const m = data as unknown as Member | null;
  if (!m || !canManageOutlet(staff, m.invited_outlet_id)) notFound();

  const st = memberStatus(m);
  const current = m.assignments.filter((a) => a.status === "active" || a.status === "scheduled");

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
      <div className="flex flex-col gap-6">
        <Link href="/admin/member" className="text-link self-start !min-h-0">← Semua member</Link>
        <header className="flex flex-col gap-2">
          <p className={`label ${STATUS_STYLE[st.kind]}`}>{st.label}</p>
          <h1 className="page-title">{m.name}</h1>
        </header>
        <dl className="lined text-[15px]">
          {[
            ["Nomor HP", formatPhone(m.phone)],
            ["Outlet", m.outlets ? `${m.outlets.name}${m.outlets.city ? " · " + m.outlets.city : ""}` : "-"],
            ["Diundang oleh", `${m.staff_accounts?.name ?? "-"} · ${fmt(m.joined_at)}`],
            ["Aktivasi", m.activated_at ? fmt(m.activated_at, true) : st.kind === "pending" ? `Undangan berlaku s.d. ${fmt(st.until, true)}` : "Belum"],
          ].map(([k, v]) => (
            <div key={k} className="grid grid-cols-[120px_1fr] gap-4 py-3 md:grid-cols-[150px_1fr]">
              <dt className="label pt-0.5">{k}</dt><dd>{v}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="flex flex-col gap-10">
        {st.kind !== "active" && (
          <section className="flex flex-col gap-4" aria-labelledby="undangan">
            <h2 id="undangan" className="section-title">Undangan</h2>
            <Reissue memberId={m.id} pending={st.kind === "pending"} />
          </section>
        )}
        <section className="flex flex-col gap-4" aria-labelledby="paket">
          <h2 id="paket" className="section-title">Paket</h2>
          {current.length ? (
            <ul className="lined">
              {current.map((a) => (
                <li key={a.id} className="grid grid-cols-[1fr_auto] items-baseline gap-4 py-4">
                  <b className="font-bold uppercase">{a.packages.name}</b>
                  <span className="label">{a.status === "scheduled" ? `Mulai ${fmt(a.start_date)}` : a.end_date ? `S.d. ${fmt(a.end_date)}` : "Tanpa batas"}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="border border-dashed border-outline-variant p-4 text-sm text-on-surface-variant">
              Belum ada paket. Fitur assign paket menyusul di tahap berikutnya.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
