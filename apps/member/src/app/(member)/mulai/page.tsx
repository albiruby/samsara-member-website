import type { Metadata } from "next";
import Link from "next/link";
import { OnboardingCard } from "@/components/push";
import { requireMember } from "@/lib/member";
import { adminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Selamat datang · Samsara Membership", robots: { index: false } };
export const instant = false;

// Brief (onboarding): setelah PIN dibuat, member dipandu pasang ke layar utama dan mengizinkan
// notifikasi, lalu membaca pesan sambutan dari Samsara Group.
export default async function MulaiPage() {
  const m = await requireMember();
  const { data } = await adminClient().from("app_settings").select("value").eq("key", "welcome_message").maybeSingle();
  const welcome = (data?.value as string | undefined) || "Selamat datang di Samsara Membership. Tunjukkan kartu member ke staff saat berkunjung.";
  return (
    <div className="m-wrap flex max-w-xl flex-col gap-5 pt-5 md:pt-10">
      <header className="flex flex-col gap-2">
        <p className="samsara-mono-label text-brass">Akunmu sudah aktif</p>
        <h1 className="font-display text-2xl font-bold tracking-tight md:text-3xl">Selamat datang, {m.name.split(" ")[0]}</h1>
        <p className="text-[15px] leading-relaxed text-muted">{welcome}</p>
      </header>
      <OnboardingCard force />
      <Link href="/beranda" className="btn btn-dark md:!w-auto md:self-start md:px-8">Lanjut ke beranda</Link>
    </div>
  );
}
