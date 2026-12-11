import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell, PHOTOS } from "@/components/ambience";
import { currentStaff } from "@/lib/staff";
import type { DevFillAccount } from "@/components/dev-fill";
import { IS_DEV } from "@/lib/dev";
import { StaffLoginForm } from "./login-form";

export const metadata: Metadata = { title: "Masuk tim · Samsara Membership", robots: { index: false } };
export const instant = false;

export default async function AdminMasukPage() {
  const { staff } = await currentStaff();
  if (staff) redirect("/admin");

  // Tombol akun uji hanya ada saat `pnpm dev`; build production tidak pernah mengirim nilainya.
  const env = process.env;
  const dev: DevFillAccount[] = !IS_DEV ? [] : [
    { label: "Superadmin uji", email: env.DEV_SUPERADMIN_EMAIL, password: env.DEV_SUPERADMIN_PASSWORD },
    { label: "Admin outlet uji", email: env.DEV_ADMIN_EMAIL, password: env.DEV_ADMIN_PASSWORD },
  ].flatMap(({ label, email, password }) => (email && password ? [{ label, values: { email, password } }] : []));

  return (
    <AuthShell photo={PHOTOS.lounge}>
      <header className="flex flex-col gap-3">
        <p className="label label-accent">Tim Samsara</p>
        <h1 className="page-title">Masuk admin</h1>
        <p className="lead">Untuk admin outlet dan superadmin. Superadmin juga diminta kode dari aplikasi authenticator.</p>
      </header>
      <StaffLoginForm dev={dev.length ? dev : undefined} />
      <div className="lined text-sm text-on-surface-variant">
        <p className="py-4"><b className="label block text-on-surface">Belum punya akun?</b>Akun tim dibuat superadmin dan diaktifkan lewat link aktivasi.</p>
        <p className="py-4"><b className="label block text-on-surface">Lupa password?</b>Minta link reset ke superadmin.</p>
      </div>
    </AuthShell>
  );
}
