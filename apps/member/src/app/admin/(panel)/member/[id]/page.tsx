import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formatPhone } from "@/lib/phone";
import { canResetPin, canSeePayment, canViewMember, isOwnMember } from "@/lib/member-access";
import { requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";
import { memberStatus, type MemberStatus, type TokenRow } from "../status";
import { Icon } from "../../admin-icons";
import { fmtDate } from "@/lib/dates";
import { rupiah } from "@/lib/packages";
import { ActionForm } from "@/components/action-form";
import { CloseForm } from "./close-form";
import { deleteMember, pinResetLink, setMemberStatus, updateMember } from "./manage-actions";
import { Reissue } from "./reissue";

export const metadata: Metadata = { title: "Detail member · Admin Samsara", robots: { index: false } };
export const instant = false;

type Member = {
  id: string; name: string; phone: string; activated_at: string | null; account_status: string; joined_at: string;
  email: string | null; birth_date: string | null; membership_valid_until: string | null;
  invited_outlet_id: string; outlets: { name: string; city: string | null } | null;
  staff_accounts: { name: string } | null; member_tokens: TokenRow[];
  assignments: Assignment[];
};

type Assignment = {
  id: string; status: "scheduled" | "active" | "expired" | "ended" | "cancelled"; start_date: string; end_date: string | null;
  created_at: string; close_reason: string | null; assigned_outlet_id: string | null;
  packages: { name: string }; package_versions: { version_no: number };
  payments: { method: string; amount_idr: number; status: string; esb_receipt_no: string | null } | null;
};

const ASG_STATUS: Record<Assignment["status"], string> = {
  active: "Aktif", scheduled: "Terjadwal", expired: "Berakhir", ended: "Diakhiri", cancelled: "Dibatalkan",
};
const METHOD: Record<string, string> = { cash: "Tunai", qris: "QRIS", card: "Kartu", bank_transfer: "Transfer", complimentary: "Komplimen", gateway: "Online" };
const PAY_STATUS: Record<string, string> = { awaiting_verification: "menunggu verifikasi", rejected: "ditolak", refunded: "dikembalikan" };

const STATUS_PILL: Record<MemberStatus["kind"], string> = {
  active: "bg-emerald-50 text-emerald-800", pending: "bg-amber-50 text-amber-900", expired: "bg-red-50 text-error",
};
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

const fmt = (d: string, time = false) => new Intl.DateTimeFormat("id-ID", {
  day: "numeric", month: "long", year: "numeric", ...(time ? { hour: "2-digit", minute: "2-digit" } : {}), timeZone: "Asia/Jakarta",
}).format(new Date(d));

export default async function MemberDetailPage({ params, searchParams }: PageProps<"/admin/member/[id]">) {
  const staff = await requireStaff();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();

  const { data, error } = await adminClient()
    .from("members")
    .select(`id, name, phone, email, birth_date, membership_valid_until, activated_at, account_status, joined_at, invited_outlet_id,
      outlets!members_invited_outlet_id_fkey(name, city), staff_accounts!members_invited_by_fkey(name),
      member_tokens(purpose, expires_at, used_at, revoked_at, created_at),
      assignments(id, status, start_date, end_date, created_at, close_reason, assigned_outlet_id, packages!inner(name),
        package_versions(version_no), payments(method, amount_idr, status, esb_receipt_no))`)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error("Gagal memuat member", { cause: error });
  const m = data as unknown as Member | null;
  if (!m || !canViewMember(staff)) notFound();
  // Reset PIN: outlet pengundang, outlet yang memberi paket aktif, atau superadmin.
  const own = canResetPin(staff, m.invited_outlet_id, m.assignments.filter((a) => a.status === "active").map((a) => a.assigned_outlet_id));

  // Tanggal lahir member outlet lain disembunyikan sampai ia punya paket dari outlet ini.
  const mine = isOwnMember(staff, m.invited_outlet_id, m.assignments.map((a) => a.assigned_outlet_id));

  const st = memberStatus(m);
  const { data: guard } = await adminClient().from("login_guards").select("locked_until, hard_locked_at")
    .eq("subject_kind", "member").eq("identifier", m.phone).maybeSingle();
  const locked = !!guard?.hard_locked_at || (!!guard?.locked_until && new Date(guard.locked_until) > new Date());
  const isSuper = staff.role === "superadmin";
  const sp = await searchParams;
  const justAssigned = sp.assign === "1";
  const registered = sp.terdaftar === "1";
  const byDate = [...m.assignments].sort((a, b) => b.start_date.localeCompare(a.start_date) || b.created_at.localeCompare(a.created_at));
  const current = byDate.filter((a) => a.status === "active" || a.status === "scheduled");
  const past = byDate.filter((a) => a.status !== "active" && a.status !== "scheduled");

  return (
    <div className="flex flex-col gap-8">
      <Link href="/admin/member" className="text-link inline-flex items-center gap-2 self-start !min-h-0 no-underline hover:underline"><Icon name="panah" size={16} className="rotate-180" />Semua member</Link>
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <div className="flex min-w-0 items-center gap-5">
          <span aria-hidden="true" className="grid size-[76px] shrink-0 place-items-center rounded-full bg-charcoal text-[28px] font-bold text-white">{initials(m.name)}</span>
          <div className="flex min-w-0 flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="page-title">{m.name}</h1>
              <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-semibold ${STATUS_PILL[st.kind]}`}><span className="size-1.5 rounded-full bg-current" />{st.label}</span>
            </div>
            <p className="text-[15px] text-on-surface-variant">{m.outlets ? `${m.outlets.name}${m.outlets.city ? " · " + m.outlets.city : ""} · ` : ""}{formatPhone(m.phone)}</p>
          </div>
        </div>
        {m.account_status === "active" && <Link href={`/admin/member/${m.id}/paket`} className="btn btn-dark !w-auto px-6"><Icon name="tambah" size={18} />Assign paket</Link>}
      </header>

      {registered && (
        <p role="status" className="border-l-2 border-[#2f5a34] bg-white px-4 py-3 text-sm font-semibold">
          Nomor ini sudah terdaftar sebagai member. {m.account_status === "active" ? "Assign paket langsung dari halaman ini." : "Akun ini sedang diblokir."}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:items-start lg:gap-8">
      <section className="card p-5 md:p-6" aria-labelledby="profil">
        <h2 id="profil" className="section-title">Detail profil</h2>
        <dl className="mt-3 text-[15px]">
          {[
            ["Nomor HP", formatPhone(m.phone)],
            ["Outlet", m.outlets ? `${m.outlets.name}${m.outlets.city ? " · " + m.outlets.city : ""}` : "-"],
            ["Diundang oleh", `${m.staff_accounts?.name ?? "-"} · ${fmt(m.joined_at)}`],
            ["Aktivasi", m.activated_at ? fmt(m.activated_at, true) : st.kind === "pending" ? `Undangan berlaku s.d. ${fmt(st.until, true)}` : "Belum"],
            ["Tanggal lahir", mine ? (m.birth_date ? fmtDate(m.birth_date) : "-") : "Disembunyikan (member outlet lain)"],
            ["Email", m.email ?? "-"],
            ["Membership", m.membership_valid_until ? `Berlaku s.d. ${fmtDate(m.membership_valid_until)}` : "Tanpa batas"],
            ...(locked ? [["Login", guard?.hard_locked_at ? "Terkunci, perlu reset PIN" : "Terkunci sementara (15 menit)"]] : []),
          ].map(([k, v]) => (
            <div key={k} className="grid grid-cols-[120px_1fr] gap-4 border-t border-black/8 py-3.5 first:border-t-0 md:grid-cols-[150px_1fr]">
              <dt className="text-on-surface-variant">{k}</dt><dd className="font-medium">{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="flex flex-col gap-6">
        {st.kind !== "active" && (
          <section className="card flex flex-col gap-4 p-5 md:p-6" aria-labelledby="undangan">
            <h2 id="undangan" className="section-title">Undangan</h2>
            <Reissue memberId={m.id} pending={st.kind === "pending"} />
          </section>
        )}
        {own && m.activated_at && m.account_status === "active" && (
          <section className="card flex flex-col gap-3 p-5 md:p-6" aria-labelledby="pin">
            <h2 id="pin" className="section-title">Reset PIN</h2>
            <p className="text-[15px] text-on-surface-variant">
              Untuk member yang lupa PIN atau terkunci. Cek identitasnya dulu (kartu identitas atau hadir langsung di outlet).
              Link berlaku 24 jam; saat dipakai, semua HP lain ikut keluar.
            </p>
            <ActionForm action={pinResetLink} submit="Buat link reset PIN" pendingLabel="Membuat link..." variant="outline">
              <input type="hidden" name="id" value={m.id} />
              <label className="flex items-start gap-3 text-sm">
                <input type="checkbox" name="verified" className="mt-0.5 size-5 shrink-0 accent-[var(--primary)]" />
                <span>Identitas member sudah saya cek.</span>
              </label>
            </ActionForm>
          </section>
        )}
        <section className="card flex flex-col gap-4 p-5 md:p-6" aria-labelledby="paket">
          <div className="flex items-center justify-between gap-4">
            <h2 id="paket" className="section-title">Paket</h2>
            {m.account_status === "active" && <Link href={`/admin/member/${m.id}/paket`} className="btn btn-dark !w-auto px-6">Assign paket</Link>}
          </div>
          {justAssigned && <p role="status" className="border-l-2 border-[#2f5a34] bg-white px-4 py-3 text-sm font-semibold">Paket di-assign dan pembayaran tercatat.</p>}
          {current.length ? (
            <ul className="lined">
              {current.map((a) => <AssignmentRow key={a.id} a={a} canClose={staff.role === "superadmin"} showPay={canSeePayment(staff, a.assigned_outlet_id)} />)}
            </ul>
          ) : (
            <p className="border border-dashed border-outline-variant p-4 text-sm text-on-surface-variant">Belum ada paket yang berjalan.</p>
          )}
          {past.length > 0 && (
            <details className="mt-2">
              <summary className="label cursor-pointer">Riwayat paket · {past.length}</summary>
              <ul className="lined mt-3">{past.map((a) => <AssignmentRow key={a.id} a={a} canClose={false} showPay={canSeePayment(staff, a.assigned_outlet_id)} />)}</ul>
            </details>
          )}
        </section>

        {isSuper && (
          <section className="card flex flex-col gap-4 p-5 md:p-6" aria-labelledby="ubah">
            <h2 id="ubah" className="section-title">Ubah data</h2>
            <ActionForm action={updateMember} submit="Simpan data" className="grid gap-4 md:grid-cols-2">
              <input type="hidden" name="id" value={m.id} />
              <label className="field"><span className="label">Nama lengkap</span>
                <input name="name" className="field-input" defaultValue={m.name} maxLength={80} /></label>
              <label className="field"><span className="label">Nomor HP</span>
                <input name="phone" inputMode="tel" className="field-input" defaultValue={formatPhone(m.phone)} /></label>
              <label className="field"><span className="label">Email</span>
                <input name="email" type="email" className="field-input" defaultValue={m.email ?? ""} /></label>
              <label className="field"><span className="label">Tanggal lahir</span>
                <input name="birth" type="date" className="field-input" defaultValue={m.birth_date ?? ""} /></label>
              <label className="field md:col-span-2"><span className="label">Membership berlaku sampai <span className="normal-case tracking-normal">(kosong = tanpa batas)</span></span>
                <input name="until" type="date" className="field-input md:max-w-xs" defaultValue={m.membership_valid_until ?? ""} /></label>
              <label className="flex items-start gap-3 text-[15px] leading-snug md:col-span-2">
                <input type="checkbox" name="expire_confirm" className="mt-1 size-5 shrink-0" />
                <span>Saya paham: tanggal yang sudah lewat langsung menghentikan klaim benefit member ini.</span>
              </label>
            </ActionForm>
          </section>
        )}

        {isSuper && m.activated_at && (
          <section className="card flex flex-col gap-3 p-5 md:p-6" aria-labelledby="blokir">
            <h2 id="blokir" className="section-title">{m.account_status === "active" ? "Blokir member" : "Aktifkan member"}</h2>
            <p className="text-[15px] text-on-surface-variant">
              {m.account_status === "active"
                ? "Member tidak bisa login, QR-nya berhenti berlaku, dan scan ditolak. Paket dan riwayat tetap tersimpan."
                : "Member bisa login lagi dengan PIN yang lama."}
            </p>
            <ActionForm action={setMemberStatus} submit={m.account_status === "active" ? "Blokir" : "Aktifkan"} variant="outline"
              confirm={m.account_status === "active" ? `Blokir ${m.name}?` : undefined}>
              <input type="hidden" name="id" value={m.id} />
              <input type="hidden" name="status" value={m.account_status === "active" ? "blocked" : "active"} />
              {m.account_status === "active" && (
                <label className="field"><span className="label">Alasan</span>
                  <input name="reason" className="field-input" maxLength={200} /></label>
              )}
            </ActionForm>
          </section>
        )}

        {isSuper && !m.activated_at && (
          <section className="card flex flex-col gap-3 p-5 md:p-6" aria-labelledby="hapus">
            <h2 id="hapus" className="section-title text-error">Hapus permanen</h2>
            <p className="text-[15px] text-on-surface-variant">
              Khusus member yang belum pernah aktivasi dan tidak punya riwayat pembayaran/pemakaian. Data yang
              sudah punya riwayat keuangan tidak bisa dihapus — blokir saja akunnya supaya laporan tetap utuh.
            </p>
            <ActionForm action={deleteMember} submit="Hapus permanen" variant="outline"
              confirm={`Hapus permanen ${m.name}? Data tidak bisa dikembalikan.`}>
              <input type="hidden" name="id" value={m.id} />
              <label className="field"><span className="label">Ketik HAPUS untuk konfirmasi</span>
                <input name="confirm" className="field-input" autoComplete="off" /></label>
            </ActionForm>
          </section>
        )}
      </div>
      </div>
    </div>
  );
}

function AssignmentRow({ a, canClose, showPay }: { a: Assignment; canClose: boolean; showPay: boolean }) {
  const p = showPay ? a.payments : null;
  const period = a.status === "scheduled"
    ? `Mulai ${fmtDate(a.start_date)}${a.end_date ? " s.d. " + fmtDate(a.end_date) : ""}`
    : `${fmtDate(a.start_date)} – ${a.end_date ? fmtDate(a.end_date) : "tanpa batas"}`;
  return (
    <li className="grid grid-cols-[1fr_auto] items-start gap-x-4 gap-y-1 py-4">
      <b className="font-bold uppercase">{a.packages.name} <span className="label normal-case">v{a.package_versions.version_no}</span></b>
      <span className={`label ${a.status === "active" ? "text-[#2f5a34]" : a.status === "scheduled" ? "label-accent" : ""}`}>{ASG_STATUS[a.status]}</span>
      <span className="text-sm text-on-surface-variant">{period}</span>
      {canClose && (a.status === "active" || a.status === "scheduled") ? <CloseForm assignmentId={a.id} scheduled={a.status === "scheduled"} /> : <span />}
      {p && (
        <span className="col-span-full text-sm text-on-surface-variant">
          {METHOD[p.method] ?? p.method} · {rupiah(p.amount_idr)}{p.esb_receipt_no ? ` · struk ${p.esb_receipt_no}` : ""}
          {PAY_STATUS[p.status] && <b className="ml-1 font-semibold text-terracotta-text">· {PAY_STATUS[p.status]}</b>}
        </span>
      )}
      {a.close_reason && <span className="col-span-full text-sm text-on-surface-variant">Alasan: {a.close_reason}</span>}
    </li>
  );
}
