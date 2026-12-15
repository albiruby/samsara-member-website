import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { GlassShell, PHOTOS } from "@/components/ambience";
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

  // Kartu kaca: foto di kiri (desktop) atau di atas (HP & tablet), form di kartu buram.
  return (
    <GlassShell
      photo={PHOTOS.lounge}
      footer={<>
        <span>Belum jadi member? Khusus undangan outlet.</span>
        <a href="/privasi">Kebijakan privasi</a>
      </>}
    >
      <header className="flex flex-col gap-2">
        <h1 className="page-title">Masuk Member</h1>
        <p className="lead">Masukkan nomor HP dan PIN 6 digit dari undangan outlet.</p>
      </header>

      <div className="flex flex-col gap-3">
        <LoginForm dev={dev} next={next} />
        <InviteScan compact autoOpen={scan === "1"} />
      </div>
    </GlassShell>
  );
}
