import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell, PHOTOS } from "@/components/ambience";
import { currentStaff } from "@/lib/staff";
import { staffLogout } from "../masuk/actions";
import { ChallengeForm, EnrollFlow } from "./forms";

export const metadata: Metadata = { title: "Verifikasi 2 langkah · Samsara Membership", robots: { index: false } };
export const instant = false;

export default async function DuaFaktorPage() {
  const { supabase, staff } = await currentStaff();
  if (!staff) redirect("/admin/masuk");
  if (!staff.mfa_required) redirect("/admin");

  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.currentLevel === "aal2") redirect("/admin");
  const enrolled = aal?.nextLevel === "aal2";

  return (
    <AuthShell photo={PHOTOS.lounge}>
      <header className="flex flex-col gap-3">
        <p className="label label-accent">Verifikasi 2 langkah</p>
        <h1 className="page-title">{enrolled ? "Masukkan kode" : "Sambungkan authenticator"}</h1>
        <p className="lead">
          {enrolled
            ? "Buka aplikasi authenticator di HP-mu dan ketik kode Samsara Membership yang sedang tampil."
            : "Akun superadmin wajib memakai kode dari aplikasi authenticator, supaya password saja tidak cukup untuk masuk."}
        </p>
      </header>
      {enrolled ? <ChallengeForm /> : <EnrollFlow />}
      <form action={staffLogout}>
        <button className="text-link">Keluar</button>
      </form>
    </AuthShell>
  );
}
