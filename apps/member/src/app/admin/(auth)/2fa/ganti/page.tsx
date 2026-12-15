import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell, PHOTOS } from "@/components/ambience";
import { qrDataUrl } from "@/lib/links";
import { readSealedCookie } from "@/lib/mfa";
import { currentStaff } from "@/lib/staff";
import { CancelRotation, FinishRotation, StartRotation } from "./forms";

export const metadata: Metadata = { title: "Ganti authenticator · Samsara Membership", robots: { index: false } };
export const instant = false;

type Pending = { factorId: string; uri: string; secret: string };

export default async function GantiAuthenticatorPage() {
  const { supabase, staff } = await currentStaff();
  if (!staff) redirect("/admin/masuk");
  if (!staff.mfa_required) redirect("/admin");

  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.currentLevel !== "aal2") redirect("/admin/2fa");

  const { data: list } = await supabase.auth.mfa.listFactors();
  const pending = await readSealedCookie<Pending>("rotate");
  const usable = pending && list?.all.some((f) => f.id === pending.factorId && f.status !== "verified") ? pending : null;
  const qr = usable ? await qrDataUrl(usable.uri) : null;

  return (
    <AuthShell photo={PHOTOS.lounge} portal="Admin portal">
      <header className="flex flex-col gap-3">
        <p className="label label-accent">Ganti authenticator</p>
        <h1 className="page-title">{usable ? "Scan QR di HP baru" : "Konfirmasi password"}</h1>
        <p className="lead">
          {usable
            ? "Authenticator lama masih aktif sampai kode dari HP baru terbukti benar. Setelah itu faktor lama dihapus dan kamu mendapat kode pemulihan baru."
            : "Kami minta password dulu supaya sesi yang terbajak tidak bisa mengganti authenticator tanpa izin."}
        </p>
      </header>

      {qr && usable ? (
        <div className="flex flex-col gap-5">
          <div className="flex flex-col items-center gap-3 border border-outline-variant bg-white p-5">
            {/* eslint-disable-next-line @next/next/no-img-element -- QR data URI dibuat di server */}
            <img src={qr} alt="QR authenticator baru" width={200} height={200} className="size-[200px]" />
            <p className="label text-center">Tidak bisa scan? Ketik kunci ini:</p>
            <code className="break-all text-center font-mono text-sm tracking-wider">{usable.secret}</code>
          </div>
          <FinishRotation />
          <CancelRotation />
        </div>
      ) : (
        <StartRotation />
      )}

      <Link href="/admin/2fa" className="text-link">← Kembali</Link>
    </AuthShell>
  );
}
