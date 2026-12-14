"use client";

import { QrCamera } from "@/components/qr-camera";

// Kamera scan QR member di halaman admin. Logikanya ada di komponen bersama
// karena halaman masuk member juga memakai kamera yang sama.
export function Camera({ active, onRead }: { active: boolean; onRead: (text: string) => void }) {
  return (
    <QrCamera
      active={active}
      onRead={onRead}
      label="Kamera scan QR member"
      hint="Pakai kode manual di bawah."
    />
  );
}
