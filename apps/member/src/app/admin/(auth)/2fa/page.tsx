import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell, PHOTOS } from "@/components/ambience";
import { IS_DEV } from "@/lib/dev";
import { qrDataUrl } from "@/lib/links";
import { readSealedCookie, unusedRecoveryCodes } from "@/lib/mfa";
import { currentStaff } from "@/lib/staff";
import { staffLogout } from "../masuk/actions";
import { BeginEnroll, ChallengeForm, EnrollVerify } from "./forms";

export const metadata: Metadata = { title: "Verifikasi 2 langkah · Samsara Membership", robots: { index: false } };
export const instant = false;

type Pending = { factorId: string; uri: string; secret: string };

export default async function DuaFaktorPage() {
  const { supabase, staff } = await currentStaff();
  if (!staff) redirect("/admin/masuk");
  if (!staff.mfa_required) redirect("/admin");

  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();

  // Sudah lolos 2FA: halaman ini menjadi pusat keamanan akun.
  if (aal?.currentLevel === "aal2") {
    const { data: list } = await supabase.auth.mfa.listFactors();
    const factor = list?.totp.find((f) => f.status === "verified");
    const remaining = await unusedRecoveryCodes(staff.id);
    return (
      <AuthShell photo={PHOTOS.lounge} portal="Admin portal">
        <header className="flex flex-col gap-3">
          <p className="label label-accent">Keamanan akun</p>
          <h1 className="page-title">Verifikasi 2 langkah aktif</h1>
          <p className="lead">Akun ini memakai kode dari aplikasi authenticator setiap kali login.</p>
        </header>
        <dl className="card lined px-5 text-[15px]">
          <div className="grid grid-cols-[130px_1fr] gap-4 py-3">
            <dt className="label pt-0.5">Authenticator</dt>
            <dd>{factor?.friendly_name ?? "Terpasang"}</dd>
          </div>
          <div className="grid grid-cols-[130px_1fr] gap-4 py-3">
            <dt className="label pt-0.5">Kode pemulihan</dt>
            <dd>{remaining > 0 ? `${remaining} kode tersisa` : "Belum ada — ganti authenticator untuk membuat set baru"}</dd>
          </div>
        </dl>
        <Link href="/admin/2fa/ganti" className="btn btn-dark">Ganti authenticator</Link>
        <p className="text-sm text-on-surface-variant">
          Pakai ini saat pindah HP atau mengganti aplikasi. Authenticator lama tetap aktif sampai yang baru terbukti bisa dipakai.
        </p>
        <form action={staffLogout}>
          <button className="text-link text-link-quiet">Keluar</button>
        </form>
      </AuthShell>
    );
  }

  const enrolled = aal?.nextLevel === "aal2";
  if (enrolled) {
    // Tombol "Isi kode uji" hanya untuk superadmin uji saat `pnpm dev`.
    const devCode = IS_DEV && !!process.env.DEV_SUPERADMIN_TOTP_SECRET && staff.email === process.env.DEV_SUPERADMIN_EMAIL;
    return (
      <AuthShell photo={PHOTOS.lounge} portal="Admin portal">
        <header className="flex flex-col gap-3">
          <p className="label label-accent">Verifikasi 2 langkah</p>
          <h1 className="page-title">Masukkan kode</h1>
          <p className="lead">Buka aplikasi authenticator di HP-mu dan ketik kode Samsara Membership yang sedang tampil.</p>
        </header>
        <ChallengeForm dev={devCode} />
        <Link href="/admin/2fa/hilang" className="text-link">HP hilang / tidak bisa akses authenticator</Link>
        <form action={staffLogout}>
          <button className="text-link text-link-quiet">Keluar</button>
        </form>
      </AuthShell>
    );
  }

  // Belum punya faktor. QR disimpan di cookie tersegel supaya reload
  // menampilkan QR yang sama, bukan membuat entri baru di authenticator.
  const { data: list } = await supabase.auth.mfa.listFactors();
  const pending = await readSealedCookie<Pending>("enroll");
  const usable = pending && list?.all.some((f) => f.id === pending.factorId && f.status !== "verified") ? pending : null;
  const qr = usable ? await qrDataUrl(usable.uri) : null;

  return (
    <AuthShell photo={PHOTOS.lounge} portal="Admin portal">
      <header className="flex flex-col gap-3">
        <p className="label label-accent">Verifikasi 2 langkah</p>
        <h1 className="page-title">Sambungkan authenticator</h1>
        <p className="lead">
          Akun ini wajib memakai kode dari aplikasi authenticator, supaya password saja tidak cukup untuk masuk.
        </p>
      </header>
      {qr && usable ? <EnrollVerify qr={qr} secret={usable.secret} /> : <BeginEnroll />}
      <form action={staffLogout}>
        <button className="text-link text-link-quiet">Keluar</button>
      </form>
    </AuthShell>
  );
}
