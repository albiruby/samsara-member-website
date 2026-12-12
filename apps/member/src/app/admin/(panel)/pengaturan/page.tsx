import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { fmtDate, wibToday } from "@/lib/dates";
import { requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";
import { Icon } from "../admin-icons";
import { addHoliday, removeHoliday, saveNotifTemplates, savePrivacy, saveTexts } from "./actions";
import { TeksEditor } from "./teks-editor";

export const metadata: Metadata = { title: "Pengaturan · Admin Samsara", robots: { index: false } };
export const instant = false;

const SECTIONS = [
  ["libur", "Kalender libur", "event"],
  ["teks", "Teks untuk member", "member"],
  ["notif", "Notifikasi otomatis", "lonceng"],
  ["privasi", "Kebijakan privasi", "audit"],
] as const;

export default async function PengaturanPage({ searchParams }: PageProps<"/admin/pengaturan">) {
  await requireStaff(["superadmin"]);
  const sp = await searchParams;
  const part = SECTIONS.find(([k]) => k === sp.bagian)?.[0] ?? "libur";
  const db = adminClient();
  const today = wibToday();
  const [{ data: holidays }, { data: settings }] = await Promise.all([
    db.from("public_holidays").select("holiday_date, name").gte("holiday_date", `${today.slice(0, 4)}-01-01`).order("holiday_date"),
    db.from("app_settings").select("key, value, updated_at, updated_by"),
  ]);
  const latest = (settings ?? []).filter((r) => r.key === "welcome_message" || r.key === "invite_message")
    .sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)))[0];
  const editor = latest?.updated_by ? (await db.from("staff_accounts").select("name").eq("id", latest.updated_by).maybeSingle()).data?.name : null;
  const savedLabel = latest?.updated_at
    ? `Terakhir disimpan${editor ? ` oleh ${editor}` : ""} • ${fmtDate(String(latest.updated_at).slice(0, 10))}`
    : "Belum pernah disimpan.";
  const s = Object.fromEntries((settings ?? []).map((r) => [r.key, typeof r.value === "string" ? r.value : ""]));

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2 border-b border-black/8 pb-6">
        <p className="text-[15px] text-on-surface-variant"><Link href="/admin/pengaturan" className="hover:underline">Pengaturan</Link> <span aria-hidden="true">/</span> <span className="text-on-surface">{SECTIONS.find(([k]) => k === part)?.[1]}</span></p>
        <h1 className="page-title">Pengaturan</h1>
        <p className="lead max-w-2xl">Kalender libur, teks untuk member, teks notifikasi, dan kebijakan privasi.</p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-10">
        <nav aria-label="Bagian pengaturan" className="flex flex-col gap-1">
          <p className="label px-3 pb-2">Pengaturan sistem</p>
          {SECTIONS.map(([k, label, icon]) => (
            <Link key={k} href={`/admin/pengaturan?bagian=${k}`} aria-current={part === k ? "page" : undefined}
              className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-medium text-on-surface-variant hover:bg-black/5 aria-[current=page]:bg-white aria-[current=page]:text-on-surface aria-[current=page]:shadow-sm">
              <Icon name={icon} size={19} />
              <span className="flex-1">{label}</span>
              {k === "libur" && <span className="rounded-full bg-black/6 px-2 py-0.5 text-[12px] tabular-nums">{(holidays ?? []).length}</span>}
            </Link>
          ))}
          <p className="mt-4 flex items-start gap-2 border-t border-black/8 px-3 pt-4 text-[13px] text-on-surface-variant">
            <Icon name="info" size={16} className="mt-0.5 shrink-0" />Perlu hak akses Superadmin untuk mengubah pengaturan.
          </p>
        </nav>

        <div className="min-w-0">

      {part === "libur" && <section className="card grid gap-8 p-5 md:p-6 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]" aria-labelledby="libur">
        <div className="flex flex-col gap-3">
          <h2 id="libur" className="section-title">Kalender libur nasional</h2>
          <p className="text-[15px] text-on-surface-variant">
            Paket yang diatur &quot;tidak berlaku saat hari libur&quot; menolak klaim di tanggal ini. Cuti bersama tidak dihitung libur;
            tambahkan hanya kalau memang ingin diperlakukan sama.
          </p>
          <ul className="lined">
            {(holidays ?? []).length === 0 && <li className="py-3 text-on-surface-variant">Belum ada tanggal tahun ini.</li>}
            {(holidays ?? []).map((h) => (
              <li key={h.holiday_date} className={`grid grid-cols-[150px_1fr_auto] items-center gap-4 py-2 ${h.holiday_date < today ? "text-on-surface-variant" : ""}`}>
                <span className="font-mono text-sm">{fmtDate(h.holiday_date)}</span>
                <span>{h.name}</span>
                {h.holiday_date >= today ? (
                  <form action={removeHoliday}>
                    <input type="hidden" name="date" value={h.holiday_date} />
                    <button className="text-link !min-h-10 text-sm">Hapus</button>
                  </form>
                ) : <span className="label">Lewat</span>}
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col gap-3">
          <h3 className="text-[16px] font-semibold normal-case">Tambah tanggal</h3>
          <ActionForm action={addHoliday} submit="Tambah">
            <label className="field"><span className="label">Tanggal</span>
              <input name="date" type="date" className="field-input" min={today} /></label>
            <label className="field"><span className="label">Nama</span>
              <input name="name" className="field-input" maxLength={80} placeholder="Hari Raya Idul Fitri" /></label>
          </ActionForm>
        </div>
      </section>}

      {part === "teks" && <TeksEditor action={saveTexts} welcome={s.welcome_message ?? ""} invite={s.invite_message ?? ""} savedLabel={savedLabel} />}

      {part === "notif" && <section className="card flex flex-col gap-3 p-5 md:p-6" aria-labelledby="notif">
        <h2 id="notif" className="section-title">Teks notifikasi otomatis</h2>
        <p className="text-[15px] text-on-surface-variant">
          Dipakai untuk pengingat yang dikirim sistem. Kosongkan untuk memakai teks bawaan. Pengganti otomatis:
          {" "}<code className="font-mono">{"{hari}"}</code> sisa hari, <code className="font-mono">{"{paket}"}</code> nama paket,
          {" "}<code className="font-mono">{"{event}"}</code> judul event, <code className="font-mono">{"{nama}"}</code> nama member.
          Push tidak memuat data pribadi, jadi sebaiknya hindari {"{nama}"} di judul.
        </p>
        <ActionForm action={saveNotifTemplates} submit="Simpan teks notifikasi">
          <label className="field"><span className="label">Paket hampir habis · judul</span>
            <input name="tpl_expiry_title" maxLength={80} className="field-input" defaultValue={s.tpl_expiry_title} placeholder="Paket kamu habis {hari} hari lagi" /></label>
          <label className="field"><span className="label">Paket hampir habis · isi</span>
            <textarea name="tpl_expiry_body" rows={2} maxLength={200} className="field-input !h-auto py-3" defaultValue={s.tpl_expiry_body} placeholder="Perpanjang di outlet sebelum masa berlakunya berakhir." /></label>
          <label className="field"><span className="label">Pengingat event (H-1) · judul</span>
            <input name="tpl_event_title" maxLength={80} className="field-input" defaultValue={s.tpl_event_title} placeholder="Besok: {event}" /></label>
          <label className="field"><span className="label">Pengingat event (H-1) · isi</span>
            <textarea name="tpl_event_body" rows={2} maxLength={200} className="field-input !h-auto py-3" defaultValue={s.tpl_event_body} placeholder="Sampai jumpa besok. Tunjukkan QR kamu saat datang." /></label>
        </ActionForm>
      </section>}

      {part === "privasi" && <section className="card flex flex-col gap-3 p-5 md:p-6" aria-labelledby="privasi">
        <h2 id="privasi" className="section-title">Kebijakan privasi</h2>
        <p className="text-[15px] text-on-surface-variant">
          Versi aktif: <b className="font-mono">{s.privacy_policy_version || "-"}</b>. Tampil di halaman /privasi.
          Paragraf dipisah baris kosong; baris yang diawali &quot;## &quot; menjadi judul. Minta review legal sebelum go-live.
        </p>
        <ActionForm action={savePrivacy} submit="Simpan kebijakan">
          <textarea name="policy" rows={18} className="field-input !h-auto py-3 font-mono text-sm" defaultValue={s.privacy_policy} aria-label="Isi kebijakan privasi" />
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" name="bump" className="mt-0.5 size-5 shrink-0 accent-[var(--primary)]" />
            <span>Ini perubahan isi (bukan salah ketik): catat sebagai versi baru.</span>
          </label>
        </ActionForm>
      </section>}
        </div>
      </div>
    </div>
  );
}
