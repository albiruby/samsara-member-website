import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell, PHOTOS } from "@/components/ambience";
import { sessionClient } from "@/lib/supabase/server";
import type { DevFillAccount } from "@/components/dev-fill";
import { IS_DEV } from "@/lib/dev";
import { InviteScan } from "./invite-scan";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Masuk · Samsara Membership" };

// Member yang sesinya masih aktif langsung diarahkan ke beranda, jadi
// halaman ini harus menunggu cookie sesi.
export const instant = false;

export default async function MasukPage({ searchParams }: PageProps<"/masuk">) {
  const params = await searchParams;
  const nextParam = params.next;
  const next = typeof nextParam === "string" ? nextParam : undefined;
  // Shortcut PWA "Scan undangan" membuka halaman ini dengan ?scan=1.
  const scan = params.scan;
  const supabase = await sessionClient();
  const { data } = await supabase.auth.getUser();
  // Hanya sesi member yang diarahkan; sesi akun tim tetap melihat form ini.
  if (data.user?.app_metadata?.kind === "member") redirect(next?.startsWith("/e/") ? next : "/beranda");

  // Tombol "Isi akun uji" hanya ada saat `pnpm dev`; build production tidak pernah mengirim nilainya.
  const dev: DevFillAccount[] | undefined =
    IS_DEV && process.env.DEV_MEMBER_PHONE && process.env.DEV_MEMBER_PIN
      ? [{ label: "Isi akun uji", values: { phone: process.env.DEV_MEMBER_PHONE, pin: process.env.DEV_MEMBER_PIN } }]
      : undefined;

  // Sama seperti /admin/masuk: foto penuh di kiri, panel form di kanan.
  return (
    <AuthShell photo={PHOTOS.lounge}>
      <header className="flex flex-col gap-3">
        <p className="label label-accent">Samsara Membership</p>
        <h1 className="page-title">Masuk member</h1>
        <p className="lead">Pakai nomor HP dan PIN 6 digit dari undangan outlet.</p>
      </header>

      <LoginForm dev={dev} next={next} />

      <div className="lined text-sm text-on-surface-variant">
        <InviteScan autoOpen={scan === "1"} />
        <p className="py-4">
          <b className="label block text-on-surface">Lupa PIN?</b>
          Minta link reset PIN ke admin outlet.
        </p>
        <p className="py-4">
          <b className="label block text-on-surface">Belum jadi member?</b>
          Membership hanya lewat undangan tim Samsara.
        </p>
        <p className="py-4">
          <a href="/privasi" className="underline underline-offset-4 hover:text-on-surface">Kebijakan privasi</a>
        </p>
      </div>
    </AuthShell>
  );
}
