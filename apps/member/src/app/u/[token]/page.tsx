import type { Metadata } from "next";
import { Suspense } from "react";
import { GlassShell, PHOTOS } from "@/components/ambience";
import { hashToken } from "@/lib/tokens";
import { adminClient } from "@/lib/supabase/admin";
import { InviteFlow } from "./invite-flow";

export const metadata: Metadata = {
  title: "Undangan · Samsara Membership",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

export default function UndanganPage({ params }: PageProps<"/u/[token]">) {
  return (
    <GlassShell photo={PHOTOS.fasad} footer={<a href="/privasi">Kebijakan privasi</a>}>
      <Suspense fallback={<div className="h-40 animate-pulse rounded-2xl bg-surface-container" aria-busy="true" />}>
        <Invite params={params} />
      </Suspense>
    </GlassShell>
  );
}

// Membuka link TIDAK menghabiskan undangan; hanya memeriksa statusnya.
async function Invite({ params }: { params: PageProps<"/u/[token]">["params"] }) {
  const { token } = await params;
  const { data } = await adminClient()
    .from("member_tokens")
    .select("purpose, expires_at, used_at, revoked_at")
    .eq("token_hash", hashToken(token))
    .maybeSingle();
  const reset = data?.purpose === "pin_reset";

  const valid = !!data && !data.used_at && !data.revoked_at && new Date(data.expires_at) > new Date();
  const until = data
    ? new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }).format(new Date(data.expires_at))
    : "";

  if (reset) {
    return (
      <>
        <header className="flex flex-col gap-3">
          <p className="label label-accent">Reset PIN</p>
          <h1 className="page-title">{valid ? "Buat PIN baru" : "Link tidak berlaku"}</h1>
          <p className="lead">
            {valid
              ? `Link berlaku sampai ${until} WIB dan hanya bisa dipakai sekali. Setelah PIN diganti, kamu keluar dari semua HP lain.`
              : "Link reset ini sudah dipakai, dicabut, atau lewat 24 jam. Minta admin outlet membuat link baru."}
          </p>
        </header>
        {valid && <InviteFlow token={token} reset />}
      </>
    );
  }

  return (
    <>
      <header className="flex flex-col gap-3">
        <p className="label label-accent">Undangan member</p>
        <h1 className="page-title">{valid ? "Kamu diundang ke Samsara Group" : "Undangan tidak berlaku"}</h1>
        <p className="lead">
          {valid
            ? `Satu kartu untuk paket dan undangan di Samsara, Svarga, dan Grove. Undangan berlaku sampai ${until} dan hanya bisa dipakai sekali.`
            : "Undangan ini sudah dipakai, dicabut, atau lewat 7 hari. Minta admin outlet membuat undangan baru."}
        </p>
      </header>
      {valid && <InviteFlow token={token} />}
    </>
  );
}
