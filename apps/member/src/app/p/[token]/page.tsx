import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell, PHOTOS } from "@/components/ambience";
import { pairingByToken } from "@/lib/scan-pairing";
import { PhoneScanner } from "./phone-scanner";

export const metadata: Metadata = {
  title: "Scan member · Samsara",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

export default function PairingPage({ params }: PageProps<"/p/[token]">) {
  return (
    <AuthShell photo={PHOTOS.fasad} portal="Admin portal">
      <Suspense fallback={<div className="h-40 animate-pulse bg-surface-container" aria-busy="true" />}>
        <Pairing params={params} />
      </Suspense>
    </AuthShell>
  );
}

// Membuka link pairing tidak memberi akses data: halaman ini hanya mengirim
// isi QR kartu member ke desktop yang membuat pairing.
async function Pairing({ params }: { params: PageProps<"/p/[token]">["params"] }) {
  const { token } = await params;
  const pairing = await pairingByToken(token);

  if (!pairing) {
    return (
      <>
        <header className="flex flex-col gap-3">
          <p className="label label-accent">Kamera HP</p>
          <h1 className="page-title">Link sudah berakhir</h1>
          <p className="lead">
            QR pairing hanya berlaku 10 menit. Minta admin menekan &quot;Scan dari HP&quot; lagi
            di layar desktop, lalu scan QR yang baru.
          </p>
        </header>
      </>
    );
  }

  return (
    <>
      <header className="flex flex-col gap-3">
        <p className="label label-accent">Kamera HP · {pairing.outlet_name ?? "Samsara"}</p>
        <h1 className="page-title">Scan kartu member</h1>
        <p className="lead">
          Arahkan kamera ke QR di halaman kartu member. Hasilnya langsung muncul di layar desktop
          admin, dan kamu bisa lanjut scan member berikutnya.
        </p>
      </header>
      <PhoneScanner token={token} />
    </>
  );
}
