import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell, PHOTOS } from "@/components/ambience";
import { unusedRecoveryCodes } from "@/lib/mfa";
import { currentStaff } from "@/lib/staff";
import { RecoverForm } from "./forms";

export const metadata: Metadata = { title: "Pemulihan 2 langkah · Samsara Membership", robots: { index: false } };
export const instant = false;

export default async function HilangAuthenticatorPage() {
  const { supabase, staff } = await currentStaff();
  if (!staff) redirect("/admin/masuk");
  if (!staff.mfa_required) redirect("/admin");

  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.currentLevel === "aal2") redirect("/admin/2fa");

  const remaining = await unusedRecoveryCodes(staff.id);

  return (
    <AuthShell photo={PHOTOS.lounge} portal="Admin portal">
      <header className="flex flex-col gap-3">
        <p className="label label-accent">HP hilang</p>
        <h1 className="page-title">Pakai kode pemulihan</h1>
        <p className="lead">
          Masukkan password akun dan satu kode pemulihan. Semua authenticator dan sesi login akan dihapus,
          lalu kamu masuk lagi untuk menyambungkan HP baru.
        </p>
      </header>

      {remaining === 0 ? (
        <p role="alert" className="alert">
          Tidak ada kode pemulihan tersisa untuk akun ini. Hubungi superadmin lain untuk mereset 2FA lewat halaman Tim.
        </p>
      ) : (
        <>
          <p className="text-sm text-on-surface-variant">Kode pemulihan tersisa: {remaining}.</p>
          <RecoverForm />
        </>
      )}

      <Link href="/admin/2fa" className="text-link">← Kembali ke verifikasi</Link>
    </AuthShell>
  );
}
