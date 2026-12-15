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
    <AuthShell photo={PHOTOS.lounge} portal="Admin portal">
      <header className="flex flex-col gap-3">
        <h1 className="page-title">Masuk admin</h1>
        <p className="lead">Untuk admin outlet dan superadmin. Superadmin juga diminta kode dari aplikasi authenticator.</p>
      </header>
      <StaffLoginForm dev={dev.length ? dev : undefined} />
      <p className="text-center text-[13px] leading-relaxed text-on-surface-variant">
        Belum punya akun atau lupa password? Akun tim dibuat superadmin, dan link aktivasi atau reset juga dikirim olehnya.
      </p>
    </AuthShell>
  );
}
