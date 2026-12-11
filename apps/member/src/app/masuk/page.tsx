import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell, PHOTOS } from "@/components/ambience";
import { sessionClient } from "@/lib/supabase/server";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Masuk · Samsara Membership" };

// Member yang sesinya masih aktif langsung diarahkan ke beranda, jadi
// halaman ini harus menunggu cookie sesi.
export const instant = false;

export default async function MasukPage() {
  const supabase = await sessionClient();
  const { data } = await supabase.auth.getUser();
  // Hanya sesi member yang diarahkan; sesi akun tim tetap melihat form ini.
  if (data.user?.app_metadata?.kind === "member") redirect("/beranda");

  return (
    <AuthShell photo={PHOTOS.kacaPatri}>
      <header className="flex flex-col gap-3">
        <p className="label label-accent">Samsara Membership</p>
        <h1 className="page-title">Masuk member</h1>
        <p className="lead">Pakai nomor HP dan PIN yang kamu buat saat menerima undangan.</p>
      </header>
      <LoginForm />
      <div className="lined text-sm text-on-surface-variant">
        <p className="py-4"><b className="label block text-on-surface">Lupa PIN?</b>Minta link reset PIN ke admin outlet.</p>
        <p className="py-4"><b className="label block text-on-surface">Belum jadi member?</b>Membership hanya lewat undangan tim Samsara.</p>
      </div>
      {/* <a>, bukan <Link>: halaman depan adalah HTML statis di luar router aplikasi. */}
      <a href="/" className="text-link self-start">← Tentang membership</a>
    </AuthShell>
  );
}
