"use client";

import { useEffect, useState } from "react";
import { QrCamera } from "@/components/qr-camera";
import { sendScan } from "./actions";

type Status = "ready" | "sending" | "sent" | "error";

// Kamera di HP: kirim isi QR ke desktop, lalu siap untuk member berikutnya.
export function PhoneScanner({ token }: { token: string }) {
  const [status, setStatus] = useState<Status>("ready");
  const [message, setMessage] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [sent, setSent] = useState(0);

  useEffect(() => {
    if (status !== "sent") return;
    const timer = window.setTimeout(() => { setStatus("ready"); setAttempt((n) => n + 1); }, 1800);
    return () => window.clearTimeout(timer);
  }, [status]);

  const read = async (text: string) => {
    if (status === "sending" || status === "sent") return;
    setStatus("sending");
    setMessage(null);
    try {
      const result = await sendScan(token, text);
      if (result.ok) {
        setStatus("sent");
        setSent((n) => n + 1);
        navigator.vibrate?.(80);
      } else {
        setStatus("error");
        setMessage(result.error ?? "Scan belum terkirim. Coba lagi.");
      }
    } catch {
      setStatus("error");
      setMessage("Koneksi terputus. Coba lagi.");
    }
  };

  const retry = () => {
    setMessage(null);
    setStatus("ready");
    setAttempt((n) => n + 1);
  };

  return (
    <div className="flex flex-col gap-5">
      <QrCamera key={attempt} active={status === "ready"} onRead={read} label="Kamera scan kartu member"
        hint="Pastikan layar desktop admin sedang terbuka." />

      <div className="border border-outline-variant bg-white p-4" aria-live="polite">
        {status === "ready" && <p className="text-sm leading-relaxed text-on-surface-variant">Arahkan kamera ke QR di halaman kartu member.</p>}
        {status === "sending" && <p className="text-sm leading-relaxed text-on-surface-variant">Mengirim ke desktop…</p>}
        {status === "sent" && <p className="text-sm font-semibold text-[#2f5a34]">Terkirim ke desktop. Siap scan berikutnya…</p>}
        {status === "error" && (
          <div className="flex flex-col gap-3">
            <p role="alert" className="alert">{message}</p>
            <button type="button" className="btn btn-outline" onClick={retry}>Coba lagi</button>
          </div>
        )}
      </div>

      <p className="label">{sent > 0 ? `${sent} QR terkirim` : "Belum ada QR terkirim"}</p>
    </div>
  );
}
