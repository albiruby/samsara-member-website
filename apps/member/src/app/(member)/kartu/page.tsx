import type { Metadata } from "next";
import { Avatar } from "@/components/avatar";
import { fmtDate, wibToday } from "@/lib/dates";
import { requireMember } from "@/lib/member";
import { PACKAGE_SELECT, type PackageRow, TIERS } from "@/lib/member-packages";
import { adminClient } from "@/lib/supabase/admin";
import { signedUrl } from "@/lib/upload";
import { MemberQr } from "../beranda/member-qr";

export const metadata: Metadata = { title: "Kartu · Samsara Membership" };
export const instant = false;

// Kartu member dengan QR yang discan kasir.
export default async function KartuPage() {
  const m = await requireMember();
  const [{ data }, photo] = await Promise.all([
    adminClient().from("assignments").select(PACKAGE_SELECT).eq("member_id", m.id).eq("status", "active"),
    signedUrl("profile-photos", m.photo_path),
  ]);
  const tier = ((data ?? []) as unknown as PackageRow[]).find((r) => TIERS.includes(r.packages.name));
  const until = m.membership_valid_until;

  return (
    <div className="m-wrap flex flex-col gap-5 pt-5 md:pt-8">
      <header className="flex flex-col gap-1">
        <p className="samsara-mono-label text-brass">Tunjukkan ke kasir</p>
        <h1 className="font-display text-2xl font-bold tracking-tight md:text-3xl">Kartu Member</h1>
      </header>

      <section id="kartu" aria-label="Kartu member" className="samsara-card mx-auto w-full max-w-md overflow-hidden">
        <div className="flex items-center gap-4 bg-pine px-5 py-5 text-white">
          <Avatar name={m.name} url={photo} size={56} />
          <div className="min-w-0">
            <p className="truncate font-display text-lg font-bold leading-tight">{m.name}</p>
            <p className="samsara-mono-label mt-1 text-white/70">
              {tier ? `${tier.packages.name} member · ${tier.outlets.name}${tier.outlets.city ? " " + tier.outlets.city : ""}` : "Member"}
            </p>
          </div>
        </div>
        <div className="px-5 pb-6 text-center">
          <MemberQr />
        </div>
        <dl className="grid grid-cols-2 divide-x divide-hairline border-t border-hairline text-center">
          <div className="p-4">
            <dt className="samsara-mono-label text-muted">Member sejak</dt>
            <dd className="mt-1 text-sm font-semibold">{fmtDate(m.joined_at)}</dd>
          </div>
          <div className="p-4">
            <dt className="samsara-mono-label text-muted">Membership</dt>
            <dd className={`mt-1 text-sm font-semibold ${until && until < wibToday() ? "text-clay" : ""}`}>
              {!until ? "Tanpa batas" : until < wibToday() ? `Berakhir ${fmtDate(until)}` : `S.d. ${fmtDate(until)}`}
            </dd>
          </div>
        </dl>
      </section>
      <p className="mx-auto max-w-md text-center text-xs leading-relaxed text-muted">
        QR berganti tiap 30 detik dan tetap jalan tanpa sinyal. Tangkapan layar tidak bisa dipakai.
      </p>
    </div>
  );
}
