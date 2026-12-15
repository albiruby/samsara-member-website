import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell, PHOTOS } from "@/components/ambience";
import { ROLE_LABEL, type StaffRole } from "@/lib/staff";
import { hashToken } from "@/lib/tokens";
import { adminClient } from "@/lib/supabase/admin";
import { SetupForm } from "./setup-form";

export const metadata: Metadata = {
  title: "Aktivasi akun tim · Samsara Membership",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

export default function AktivasiPage({ params }: PageProps<"/admin/aktivasi/[token]">) {
  return (
    <AuthShell photo={PHOTOS.lounge} portal="Admin portal">
      <Suspense fallback={<div className="h-40 animate-pulse bg-surface-container" aria-busy="true" />}>
        <Setup params={params} />
      </Suspense>
    </AuthShell>
  );
}

type Row = { purpose: "setup" | "password_reset"; expires_at: string; used_at: string | null; revoked_at: string | null;
  staff_accounts: { name: string; email: string | null; role: StaffRole; mfa_required: boolean; auth_user_id: string | null; outlets: { name: string } | null } };

async function Setup({ params }: { params: PageProps<"/admin/aktivasi/[token]">["params"] }) {
  const { token } = await params;
  const { data } = await adminClient()
    .from("staff_tokens")
    .select("purpose, expires_at, used_at, revoked_at, staff_accounts!staff_tokens_staff_id_fkey!inner(name, email, role, mfa_required, auth_user_id, outlets(name))")
    .eq("token_hash", hashToken(token))
    .in("purpose", ["setup", "password_reset"])
    .maybeSingle();
  const row = data as unknown as Row | null;
  const s = row?.staff_accounts;
  const reset = row?.purpose === "password_reset";
  const valid = !!row && !row.used_at && !row.revoked_at && new Date(row.expires_at) > new Date() && !!s?.email
    && (reset ? !!s.auth_user_id : !s.auth_user_id);

  if (!valid || !s?.email) {
    return (
      <header className="flex flex-col gap-3">
        <p className="label label-accent">Aktivasi akun tim</p>
        <h1 className="page-title">Link tidak berlaku</h1>
        <p className="lead">Link ini sudah dipakai, dicabut, atau kedaluwarsa. Minta superadmin membuat link baru.</p>
      </header>
    );
  }

  return (
    <>
      <header className="flex flex-col gap-3">
        <p className="label label-accent">{reset ? "Reset password" : "Aktivasi akun tim"}</p>
        <h1 className="page-title">Halo, {s.name.split(" ")[0]}</h1>
        {reset ? (
          <p className="lead">Buat password baru. Semua sesi lama akan keluar setelah password diganti.</p>
        ) : (
        <p className="lead">
          Kamu didaftarkan sebagai <b className="text-on-surface">{ROLE_LABEL[s.role]}</b>
          {s.outlets ? <> di <b className="text-on-surface">{s.outlets.name}</b></> : null}. Buat password untuk masuk ke halaman admin.
          {s.mfa_required && " Setelah ini kamu akan menyambungkan aplikasi authenticator (2FA)."}
        </p>
        )}
      </header>
      <SetupForm token={token} email={s.email} reset={reset} />
    </>
  );
}
