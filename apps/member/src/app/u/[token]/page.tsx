import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell, PHOTOS } from "@/components/ambience";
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
    <AuthShell photo={PHOTOS.fasad}>
      <Suspense fallback={<div className="h-40 animate-pulse bg-surface-container" aria-busy="true" />}>
        <Invite params={params} />
      </Suspense>
    </AuthShell>
  );
}

// Membuka link TIDAK menghabiskan undangan; hanya memeriksa statusnya.
async function Invite({ params }: { params: PageProps<"/u/[token]">["params"] }) {
  const { token } = await params;
  const { data } = await adminClient()
    .from("member_tokens")
    .select("expires_at, used_at, revoked_at")
    .eq("token_hash", hashToken(token))
    .eq("purpose", "invite")
    .maybeSingle();

  const valid = !!data && !data.used_at && !data.revoked_at && new Date(data.expires_at) > new Date();
  const until = data
    ? new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", timeZone: "Asia/Jakarta" }).format(new Date(data.expires_at))
    : "";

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
