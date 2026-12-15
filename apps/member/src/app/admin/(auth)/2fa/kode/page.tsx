import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell, PHOTOS } from "@/components/ambience";
import { readSealedCookie } from "@/lib/mfa";
import { currentStaff } from "@/lib/staff";
import { finishCodes } from "../actions";
import { RecoveryCodes } from "../recovery-codes";

export const metadata: Metadata = { title: "Kode pemulihan · Samsara Membership", robots: { index: false } };
export const instant = false;

export default async function KodePemulihanPage() {
  const { staff } = await currentStaff();
  if (!staff) redirect("/admin/masuk");
  const data = await readSealedCookie<{ codes: string[] }>("codes");
  if (!data?.codes?.length) redirect("/admin");

  return (
    <AuthShell photo={PHOTOS.lounge} portal="Admin portal">
      <header className="flex flex-col gap-3">
        <p className="label label-accent">Kode pemulihan</p>
        <h1 className="page-title">Simpan 10 kode ini</h1>
        <p className="lead">
          Kode ini menggantikan authenticator kalau HP hilang atau rusak. Masing-masing hanya bisa dipakai sekali.
          Halaman ini tidak bisa dibuka lagi setelah ditutup.
        </p>
      </header>
      <RecoveryCodes codes={data.codes} />
      <form action={finishCodes}>
        <button className="btn btn-dark">Selesai</button>
      </form>
    </AuthShell>
  );
}
