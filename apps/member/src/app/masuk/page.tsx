import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AmbienceImage, PHOTOS } from "@/components/ambience";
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

  return (
    <div className="m-app flex flex-col" style={{ paddingBottom: "max(0.75rem, var(--safe-bottom))" }}>
      <header className="border-b border-hairline" style={{ paddingTop: "var(--safe-top)" }}>
        <div className="m-wrap flex h-14 items-center justify-between">
          <a href="/" aria-label="Samsara Group, ke halaman depan" className="inline-flex min-h-11 items-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/assets/samsara-black.webp" alt="" width={600} height={163} className="h-auto w-[104px]" />
          </a>
          <span className="samsara-mono-label text-pine">Membership</span>
        </div>
      </header>

      {/* HP: foto di atas form. Tablet & desktop: foto dan form berdampingan. */}
      <div className="m-wrap flex flex-1 flex-col gap-4 pt-5 md:grid md:grid-cols-2 md:items-stretch md:gap-8 md:py-10 lg:gap-12">
        <figure className="md:flex md:flex-col">
          <div className="m-photo aspect-[16/7] rounded-2xl border border-hairline md:aspect-auto md:min-h-[480px] md:flex-1">
            <AmbienceImage photo={PHOTOS.lounge} sizes="(min-width: 768px) 50vw, 100vw" priority />
          </div>
          <figcaption className="samsara-mono-label mt-2 text-brass">{PHOTOS.lounge.caption}</figcaption>
        </figure>

        <div className="flex w-full flex-col md:mx-auto md:max-w-[560px] md:justify-center">
        <section className="samsara-card p-5 md:p-7">
          <p className="samsara-mono-label text-brass">Samsara Membership</p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight">Masuk member</h1>
          <p className="mt-1.5 text-sm text-muted">Pakai nomor HP dan PIN 6 digit dari undangan outlet.</p>

          <LoginForm dev={dev} next={next} />

          <div className="mt-5 divide-y divide-hairline border-t border-hairline text-sm">
            <InviteScan autoOpen={scan === "1"} />
            <div className="py-3.5">
              <p className="samsara-mono-label text-brass">Lupa PIN?</p>
              <p className="mt-1 text-muted">Minta link reset PIN ke admin outlet.</p>
            </div>
            <div className="pt-3.5">
              <p className="samsara-mono-label text-brass">Belum jadi member?</p>
              <p className="mt-1 text-muted">Membership hanya lewat undangan tim Samsara.</p>
            </div>
          </div>
        </section>

        <p className="py-3 text-center">
          <a href="/privasi" className="text-xs text-muted underline underline-offset-4">Kebijakan privasi</a>
        </p>
        </div>
      </div>
    </div>
  );
}
