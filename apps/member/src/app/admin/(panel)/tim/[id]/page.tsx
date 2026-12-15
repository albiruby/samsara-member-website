import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { outletLabel } from "@/lib/outlets";
import { formatPhone } from "@/lib/phone";
import { ROLE_LABEL, requireStaff, type StaffRole } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";
import { deleteStaff, resetMfa, setStaffMfa, setStaffStatus, setSwitchPin, staffLink, unlockStaff, updateStaff } from "../actions";

export const metadata: Metadata = { title: "Akun tim · Admin Samsara", robots: { index: false } };
export const instant = false;

type Account = {
  id: string; name: string; role: StaffRole; email: string | null; phone: string | null; status: string;
  auth_user_id: string | null; switch_pin_hash: string | null; outlet_id: string | null; created_at: string;
  mfa_required: boolean;
  outlets: { name: string; city: string | null } | null;
};

const fmt = (d: string) => new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }).format(new Date(d));

export default async function AkunTimPage({ params }: PageProps<"/admin/tim/[id]">) {
  const actor = await requireStaff();
  const isSuper = actor.role === "superadmin";
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = adminClient();
  const [{ data }, { data: outlets }, { data: guards }, { data: shifts }] = await Promise.all([
    db.from("staff_accounts").select("id, name, role, email, phone, status, auth_user_id, switch_pin_hash, outlet_id, created_at, mfa_required, outlets(name, city)").eq("id", id).maybeSingle(),
    db.from("outlets").select("id, name, city").neq("status", "inactive").order("name"),
    db.from("login_guards").select("identifier, locked_until, hard_locked_at").eq("subject_kind", "staff"),
    db.from("device_shifts").select("id, started_at, ended_at, outlet_devices(label)").eq("staff_id", id).order("started_at", { ascending: false }).limit(5),
  ]);
  const a = data as unknown as Account | null;
  if (!a) notFound();
  // Admin outlet hanya membuka staff kasir di outletnya sendiri.
  if (!isSuper && (a.role !== "staff" || !actor.outlet_id || a.outlet_id !== actor.outlet_id)) notFound();

  const mfaFactors = a.auth_user_id
    ? ((await db.auth.admin.mfa.listFactors({ userId: a.auth_user_id })).data?.factors ?? []).filter((f) => f.status === "verified").length
    : 0;

  const mine = (guards ?? []).filter((g) => g.identifier === a.email || g.identifier === `pin:${a.id}`);
  const locked = mine.some((g) => g.hard_locked_at || (g.locked_until && new Date(g.locked_until) > new Date()));
  const self = a.id === actor.id;
  const recent = (shifts ?? []) as unknown as { id: string; started_at: string; ended_at: string | null; outlet_devices: { label: string } }[];

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
      <div className="flex flex-col gap-6">
        <Link href="/admin/tim" className="text-link self-start !min-h-0">← Tim</Link>
        <header className="flex flex-col gap-2">
          <p className={`label ${a.status === "active" ? "text-[#2f5a34]" : "text-error"}`}>
            {a.status === "active" ? "Aktif" : "Nonaktif"}{locked ? " · login terkunci" : ""}
          </p>
          <h1 className="page-title">{a.name}</h1>
        </header>
        <dl className="card lined px-5 text-[15px]">
          {[
            ["Peran", ROLE_LABEL[a.role]],
            ["Outlet", a.outlets ? outletLabel(a.outlets) : "Semua outlet"],
            ["Email", a.email ?? "-"],
            ["Nomor HP", a.phone ? formatPhone(a.phone) : "-"],
            ["Login admin", a.role === "staff" ? "Tidak (hanya perangkat kasir)" : a.auth_user_id ? "Sudah aktivasi" : "Belum aktivasi"],
            ["2FA", a.role === "staff" ? "-" : `${a.mfa_required ? "Wajib" : "Tidak wajib"}${mfaFactors ? ` · ${mfaFactors} authenticator terpasang` : ""}`],
            ["PIN kasir", a.role === "superadmin" ? "-" : a.switch_pin_hash ? "Sudah diatur" : "Belum diatur"],
            ["Dibuat", fmt(a.created_at)],
          ].map(([k, v]) => (
            <div key={k} className="grid grid-cols-[120px_1fr] gap-4 py-3"><dt className="label pt-0.5">{k}</dt><dd>{v}</dd></div>
          ))}
        </dl>
        {recent.length > 0 && (
          <section className="card flex flex-col gap-2 p-5 md:p-6">
            <h2 className="label label-accent">Shift kasir terakhir</h2>
            <ul className="lined text-sm">
              {recent.map((s) => (
                <li key={s.id} className="py-2">{s.outlet_devices.label} · {fmt(s.started_at)}{s.ended_at ? "" : " · sedang aktif"}</li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <div className="flex flex-col gap-10">
        {isSuper && <section className="card flex flex-col gap-4 p-5 md:p-6" aria-labelledby="data">
          <h2 id="data" className="section-title">Data akun</h2>
          <ActionForm action={updateStaff} submit="Simpan" className="grid gap-4 md:grid-cols-2">
            <input type="hidden" name="id" value={a.id} />
            <label className="field"><span className="label">Nama</span>
              <input name="name" className="field-input" defaultValue={a.name} maxLength={60} /></label>
            <label className="field"><span className="label">Nomor HP</span>
              <input name="phone" inputMode="tel" className="field-input" defaultValue={a.phone ? formatPhone(a.phone) : ""} /></label>
            {a.role !== "superadmin" && (
              <label className="field"><span className="label">Outlet</span>
                <select name="outlet" className="field-input" defaultValue={a.outlet_id ?? ""}>
                  {(outlets ?? []).map((o) => <option key={o.id} value={o.id}>{outletLabel(o)}</option>)}
                </select></label>
            )}
          </ActionForm>
        </section>}

        {isSuper && a.role !== "staff" && a.email && a.status === "active" && (
          <section className="card flex flex-col gap-3 p-5 md:p-6" aria-labelledby="pw">
            <h2 id="pw" className="section-title">{a.auth_user_id ? "Reset password" : "Link aktivasi"}</h2>
            <p className="text-[15px] text-on-surface-variant">
              {a.auth_user_id
                ? "Buat link sekali pakai (24 jam) untuk membuat password baru. Semua sesi login akun ini keluar setelah link dipakai."
                : "Link lama hanya tampil sekali. Buat link aktivasi baru (72 jam); link lama otomatis tidak berlaku."}
            </p>
            <ActionForm action={staffLink} submit={a.auth_user_id ? "Buat link reset password" : "Buat link aktivasi"} pendingLabel="Membuat link..." variant="outline">
              <input type="hidden" name="id" value={a.id} />
            </ActionForm>
          </section>
        )}

        {a.role !== "staff" && (
          <section className="card flex flex-col gap-3 p-5 md:p-6" aria-labelledby="mfa-policy">
            <h2 id="mfa-policy" className="section-title">Kebijakan 2FA</h2>
            <p className="text-[15px] text-on-surface-variant">
              {a.role === "superadmin"
                ? "Superadmin wajib memakai authenticator. Kebijakan ini tidak bisa dimatikan."
                : "Kalau diwajibkan, pemilik akun menyambungkan authenticator saat login berikutnya. Mematikan kebijakan tidak menghapus faktor yang sudah terpasang."}
            </p>
            {a.role === "admin" && (
              <ActionForm action={setStaffMfa} submit="Simpan kebijakan" variant="outline">
                <input type="hidden" name="id" value={a.id} />
                <label className="flex items-center gap-3 text-[15px]">
                  <input type="checkbox" name="mfa" defaultChecked={a.mfa_required} className="size-5" />
                  Wajib 2FA saat login
                </label>
              </ActionForm>
            )}
          </section>
        )}

        {a.role !== "staff" && a.auth_user_id && !self && (
          <section className="card flex flex-col gap-3 p-5 md:p-6" aria-labelledby="mfa">
            <h2 id="mfa" className="section-title">Reset 2FA</h2>
            <p className="text-[15px] text-on-surface-variant">Untuk HP authenticator yang hilang. Pastikan identitas pemilik akun sebelum mereset.</p>
            <ActionForm action={resetMfa} submit="Reset 2FA" variant="outline" confirm={`Reset 2FA ${a.name}? Authenticator lama berhenti berlaku.`}>
              <input type="hidden" name="id" value={a.id} />
            </ActionForm>
          </section>
        )}

        {a.role !== "superadmin" && (
          <section className="card flex flex-col gap-3 p-5 md:p-6" aria-labelledby="pin">
            <h2 id="pin" className="section-title">PIN kasir</h2>
            <p className="text-[15px] text-on-surface-variant">Dipakai untuk masuk shift di perangkat kasir. Ketik bersama pemilik akun; jangan dicatat.</p>
            <ActionForm action={setSwitchPin} submit="Simpan PIN" className="grid gap-4 md:grid-cols-2">
              <input type="hidden" name="id" value={a.id} />
              <label className="field"><span className="label">PIN baru</span>
                <input name="pin" type="password" inputMode="numeric" maxLength={6} className="field-input field-pin" autoComplete="new-password" /></label>
              <label className="field"><span className="label">Ulangi PIN</span>
                <input name="pin2" type="password" inputMode="numeric" maxLength={6} className="field-input field-pin" autoComplete="new-password" /></label>
            </ActionForm>
          </section>
        )}

        {locked && (
          <section className="card flex flex-col gap-3 p-5 md:p-6" aria-labelledby="kunci">
            <h2 id="kunci" className="section-title">Login terkunci</h2>
            <p className="text-[15px] text-on-surface-variant">Terlalu banyak password atau PIN salah. Buka kunci setelah memastikan ini pemilik akun.</p>
            <ActionForm action={unlockStaff} submit="Buka kunci" variant="outline">
              <input type="hidden" name="id" value={a.id} />
            </ActionForm>
          </section>
        )}

        {isSuper && !self && (
          <section className="card flex flex-col gap-3 p-5 md:p-6" aria-labelledby="status">
            <h2 id="status" className="section-title">{a.status === "active" ? "Nonaktifkan akun" : "Aktifkan lagi"}</h2>
            <p className="text-[15px] text-on-surface-variant">
              {a.status === "active"
                ? "Akun tidak bisa login dan shift kasirnya diakhiri. Riwayat klaim tetap tercatat atas namanya."
                : "Akun bisa dipakai lagi dengan password dan PIN yang lama."}
            </p>
            <ActionForm action={setStaffStatus} submit={a.status === "active" ? "Nonaktifkan" : "Aktifkan"} variant="outline"
              confirm={a.status === "active" ? `Nonaktifkan akun ${a.name}?` : undefined}>
              <input type="hidden" name="id" value={a.id} />
              <input type="hidden" name="status" value={a.status === "active" ? "blocked" : "active"} />
            </ActionForm>
          </section>
        )}

        {isSuper && !self && (
          <section className="card flex flex-col gap-3 p-5 md:p-6" aria-labelledby="hapus-akun">
            <h2 id="hapus-akun" className="section-title text-error">Hapus akun permanen</h2>
            <p className="text-[15px] text-on-surface-variant">
              Hanya akun yang belum punya jejak aktivitas (audit, pembayaran, klaim, shift, dan lainnya) yang bisa dihapus.
              Untuk akun lama, nonaktifkan saja supaya riwayat tetap utuh.
            </p>
            <ActionForm action={deleteStaff} submit="Hapus permanen" pendingLabel="Menghapus..." variant="outline"
              confirm={`Hapus akun ${a.name} permanen? Tindakan ini tidak bisa dibatalkan.`}>
              <input type="hidden" name="id" value={a.id} />
              <label className="field"><span className="label">Ketik HAPUS untuk konfirmasi</span>
                <input name="confirm" className="field-input" autoComplete="off" maxLength={10} /></label>
            </ActionForm>
          </section>
        )}
      </div>
    </div>
  );
}
