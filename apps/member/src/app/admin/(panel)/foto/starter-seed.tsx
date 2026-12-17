"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { seedStarterPhotos } from "./actions";

// Pertama kali halaman dibuka, foto bawaan tiap outlet disalin jadi foto awal, lalu halaman dimuat ulang.
export function StarterSeed() {
  const router = useRouter();
  const started = useRef(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    seedStarterPhotos().then((r) => { if (r.error) setError(r.error); else router.refresh(); }).catch(() => setError("Foto awal belum tersiapkan. Muat ulang halaman."));
  }, [router]);

  return <p role="status" className="card p-4 text-sm text-on-surface-variant">{error || "Menyiapkan foto awal outlet..."}</p>;
}
