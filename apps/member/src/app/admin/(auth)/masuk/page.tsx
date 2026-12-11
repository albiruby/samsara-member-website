import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell, PHOTOS } from "@/components/ambience";
import { currentStaff } from "@/lib/staff";
import { StaffLoginForm } from "./login-form";

export const metadata: Metadata = { title: "Masuk tim · Samsara Membership", robots: { index: false } };
export const instant = false;

export default async function AdminMasukPage() {
  const { staff } = await currentStaff();
  if (staff) redirect("/admin");

  return (
    <AuthShell photo={PHOTOS.lounge}>
      <header className="flex flex-col gap-3">
        <p className="label label-accent">Tim Samsara</p>
        <h1 className="page-title">Masuk admin</h1>
        <p className="lead">Untuk admin outlet dan superadmin. Superadmin juga diminta kode dari aplikasi authenticator.</p>
      </header>
      <StaffLoginForm />
      <div className="lined text-sm text-on-surface-variant">
        <p className="py-4"><b className="label block text-on-surface">Belum punya akun?</b>Akun tim dibuat superadmin dan diaktifkan lewat link aktivasi.</p>
        <p className="py-4"><b className="label block text-on-surface">Lupa password?</b>Minta link reset ke superadmin.</p>
      </div>
    </AuthShell>
  );
}
