import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Avatar } from "@/components/avatar";
import { PushSettings } from "@/components/push";
import { fmtDate, wibToday } from "@/lib/dates";
import { requireMember } from "@/lib/member";
import { adminClient } from "@/lib/supabase/admin";
import { signedUrl } from "@/lib/upload";
import { formatPhone } from "@/lib/phone";
import { LogoutButton } from "../beranda/member-qr";
import { changePin, logoutEverywhere } from "./actions";
import { PhotoForm } from "./photo-form";
import { ProfileForm } from "./profile-form";
import { saveNotifPrefs } from "./push-actions";

export const metadata: Metadata = { title: "Profil · Samsara Membership" };
export const instant = false;

export default async function ProfilPage() {
  const m = await requireMember();
  const { data: pr } = await adminClient().from("members").select("notif_prefs").eq("id", m.id).maybeSingle();
  const prefs = (pr?.notif_prefs ?? {}) as Record<string, boolean>;
  const photo = await signedUrl("profile-photos", m.photo_path);
  return (
    <div className="m-wrap grid grid-cols-1 gap-6 pb-12 pt-5 md:pt-8 lg:grid-cols-2 lg:items-start">
      <header className="flex items-center gap-5 lg:col-span-2">
        <Avatar name={m.name} url={photo} size={88} />
        <div className="flex min-w-0 flex-col gap-2">
          <p className="label label-accent">Member sejak {fmtDate(m.joined_at)}</p>
          <h1 className="page-title">{m.name}</h1>
          <p className="lead">{formatPhone(m.phone)}{m.membership_valid_until ? ` · membership s.d. ${fmtDate(m.membership_valid_until)}` : ""}</p>
        </div>
      </header>

      <div className="contents lg:flex lg:flex-col lg:gap-6">
      <section className="order-2 lg:order-none m-card flex flex-col gap-8" aria-labelledby="data">
        <h2 id="data" className="section-title">Data diri</h2>
        <PhotoForm name={m.name} photoUrl={photo} />

        <div className="flex flex-col gap-3">
          <span className="label">Identitas</span>
          <dl className="lined text-[15px]">
            {[["Nama", m.name], ["Nomor HP", formatPhone(m.phone)]].map(([k, v]) => (
              <div key={k} className="flex min-h-14 items-center gap-4 py-3">
                <dt className="w-24 shrink-0 text-on-surface-variant">{k}</dt>
                <dd className="flex min-w-0 flex-1 items-center gap-4 font-semibold">
                  <span className="min-w-0 flex-1 truncate">{v}</span>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-on-surface-variant" role="img" aria-label="Terkunci">
                  <rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" />
                </svg>
                </dd>
              </div>
            ))}
          </dl>
          <p className="text-sm text-on-surface-variant">Nama dan nomor HP diubah lewat admin outlet, supaya kartu tetap cocok dengan identitasmu.</p>
        </div>

        <div className="flex flex-col gap-3">
          <span className="label">Kontak dan tanggal lahir</span>
          <ProfileForm birth={m.birth_date ?? ""} email={m.email ?? ""} today={wibToday()} />
        </div>
      </section>

      <section className="order-4 lg:order-none m-card flex flex-col gap-4" aria-labelledby="pin">
        <h2 id="pin" className="section-title">Ganti PIN</h2>
        <ActionForm action={changePin} submit="Ganti PIN" className="grid gap-4 md:grid-cols-3">
          <label className="field"><span className="label">PIN lama</span>
            <input name="old" type="password" inputMode="numeric" maxLength={6} className="field-input field-pin" autoComplete="current-password" /></label>
          <label className="field"><span className="label">PIN baru</span>
            <input name="pin" type="password" inputMode="numeric" maxLength={6} className="field-input field-pin" autoComplete="new-password" /></label>
          <label className="field"><span className="label">Ulangi PIN baru</span>
            <input name="pin2" type="password" inputMode="numeric" maxLength={6} className="field-input field-pin" autoComplete="new-password" /></label>
        </ActionForm>
        <p className="text-sm text-on-surface-variant">Lupa PIN lama? Minta link reset PIN ke admin outlet.</p>
      </section>

      </div>
      <div className="contents lg:flex lg:flex-col lg:gap-6">
      <nav aria-label="Pintasan" className="order-1 lg:order-none m-card !py-1 md:!py-2"><div className="lined">
        {[
          ["/riwayat", "Riwayat klaim & kunjungan"],
          ["/masukan", "Kirim masukan"],
          ["/privasi", "Kebijakan privasi"],
        ].map(([href, label]) => (
          <Link key={href} href={href} className="flex min-h-14 items-center justify-between py-3 font-semibold hover:text-terracotta-text">
            {label}<span aria-hidden="true">→</span>
          </Link>
        ))}
      </div></nav>

      <section className="order-3 lg:order-none m-card flex flex-col gap-4" aria-labelledby="notif">
        <h2 id="notif" className="section-title">Notifikasi</h2>
        <PushSettings />
        <ActionForm action={saveNotifPrefs} submit="Simpan preferensi" className="flex flex-col gap-3">
          <p className="label">Kabar yang dikirim sebagai notifikasi di HP</p>
          {([["package", "Paket: akan habis, paket baru"], ["event", "Event: undangan dan pengingat"], ["announcement", "Pengumuman"], ["feedback", "Balasan masukan"]] as const).map(([k, label]) => (
            <label key={k} className="flex min-h-11 items-center gap-3">
              <input type="checkbox" name={k} defaultChecked={prefs[k] !== false} className="size-5" />
              <span>{label}</span>
            </label>
          ))}
          <p className="text-sm text-on-surface-variant">Semua kabar tetap masuk ke Inbox. Notifikasi tidak dikirim pukul 21.00–07.00 WIB.</p>
        </ActionForm>
      </section>

      <section className="order-5 lg:order-none m-card flex flex-col gap-4" aria-labelledby="keluar">
        <h2 id="keluar" className="section-title">Keluar</h2>
        <p className="text-[15px] text-on-surface-variant">
          HP hilang atau pernah masuk di HP orang lain? Keluar dari semua perangkat. QR di semua HP berhenti berlaku, termasuk HP ini.
        </p>
        <div className="flex flex-col gap-3 md:flex-row">
          <LogoutButton />
          <form action={logoutEverywhere}>
            <button className="btn btn-outline md:!w-auto md:px-8">Keluar dari semua perangkat</button>
          </form>
        </div>
      </section>
      </div>
    </div>
  );
}
